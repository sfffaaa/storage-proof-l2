import { ethers } from "hardhat";

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
  const mockScoreRegistry = await MockScoreRegistry.deploy();
  await mockScoreRegistry.setScore(agentAddr, 85);

  await ethers.provider.send("evm_mine", []);
  const blockNumber = await ethers.provider.getBlockNumber();
  
  const block = await ethers.provider.send("eth_getBlockByNumber", [
    ethers.toQuantity(blockNumber), false,
  ]);
  const stateRoot = block.stateRoot;

  const storageSlot = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["address", "uint256"],
      [agentAddr, 0]
    )
  );

  const proof = await ethers.provider.send("eth_getProof", [
    await mockScoreRegistry.getAddress(),
    [storageSlot],
    ethers.toQuantity(blockNumber),
  ]);

  // Current approach: ethers.encodeRlp treats each hex string as bytes data
  // This creates: RLP_list([RLP_bytes(node0), RLP_bytes(node1)])
  // But we need: RLP_list([node0_raw, node1_raw])
  // where node0_raw is already RLP-encoded
  
  // The fix: manually build the RLP list by concatenating raw node bytes
  // with a proper RLP list header
  
  function encodeProofNodes(nodes: string[]): string {
    // Each node is already RLP-encoded bytes
    const nodeBytes = nodes.map(n => ethers.getBytes(n));
    const totalLen = nodeBytes.reduce((s, b) => s + b.length, 0);
    
    // Build RLP list header
    let header: Uint8Array;
    if (totalLen < 56) {
      header = new Uint8Array([0xc0 + totalLen]);
    } else {
      // Long list
      const lenBytes = [];
      let len = totalLen;
      while (len > 0) {
        lenBytes.unshift(len & 0xff);
        len >>= 8;
      }
      header = new Uint8Array([0xf7 + lenBytes.length, ...lenBytes]);
    }
    
    // Concatenate header + all node bytes
    const result = new Uint8Array(header.length + totalLen);
    result.set(header, 0);
    let offset = header.length;
    for (const nb of nodeBytes) {
      result.set(nb, offset);
      offset += nb.length;
    }
    
    return ethers.hexlify(result);
  }
  
  const accountProofRlp = encodeProofNodes(proof.accountProof);
  const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);
  
  // Verify: decode the list and check that node[0] is the raw RLP
  const decoded = ethers.decodeRlp(accountProofRlp);
  console.log("decoded is array?", Array.isArray(decoded));
  if (Array.isArray(decoded)) {
    // Each element should be a bytes-string (hex)
    // But these are just hex-encoded raw bytes... 
    // Actually decodeRlp would see node0 as an RLP list since first byte is 0xf9
    // Hmm, but decodeRlp might not handle this correctly for raw items
    console.log("decoded length:", decoded.length);
    console.log("decoded[0] type:", typeof decoded[0]);
    console.log("decoded[0] (first 20):", String(decoded[0]).substring(0, 20));
  }
  
  // Check: keccak256 of the raw node0 bytes should equal stateRoot
  const node0 = ethers.getBytes(proof.accountProof[0]);
  console.log("\nkeccak256(node0):", ethers.keccak256(node0));
  console.log("stateRoot:", stateRoot);
  console.log("match?", ethers.keccak256(node0) === stateRoot);
}

main().catch(console.error);
