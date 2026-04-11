import { ethers } from "hardhat";

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
  const mockScoreRegistry = await MockScoreRegistry.deploy();
  await mockScoreRegistry.setScore(agentAddr, 85);

  await ethers.provider.send("evm_mine", []);
  const blockNumber = await ethers.provider.getBlockNumber();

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

  console.log("accountProof length:", proof.accountProof.length);
  console.log("accountProof[0] (first 20):", proof.accountProof[0].substring(0, 20));
  console.log("storageProof[0].proof:", proof.storageProof[0].proof);
  
  // Method 1: encodeRlp with hex strings directly (treats as bytes)
  const encoded1 = ethers.encodeRlp(proof.accountProof);
  console.log("\nMethod 1 - encodeRlp(hex strings):");
  console.log("length:", encoded1.length);
  console.log("first 20:", encoded1.substring(0, 20));
  
  // Decode method 1 to see what's in it
  const decoded1 = ethers.decodeRlp(encoded1);
  console.log("decoded1 length:", Array.isArray(decoded1) ? decoded1.length : 'N/A');
  if (Array.isArray(decoded1)) {
    console.log("decoded1[0] (first 30):", String(decoded1[0]).substring(0, 30));
  }
  
  // Method 2: The nodes are already RLP-encoded, so we need to concatenate them
  // and then wrap in an RLP list encoding
  // Actually the contract does: accountProofRlp.toRlpItem().toList()
  // So it expects the bytes to be an RLP-encoded list whose items are the nodes
  // Each node should be passed as its raw bytes (already RLP-encoded)
  
  // Let's check: the contract uses toList() on the whole thing
  // toRlpItem() parses it as a single RLP item
  // toList() decodes that item as a list
  // So we need: RLP_encode([node1_bytes, node2_bytes, ...])
  // where node_bytes is the raw bytes (already RLP-encoded node)
  
  // But ethers.encodeRlp(["0x...", "0x..."]) treats each hex as bytes
  // which is correct if the hex strings are the raw bytes of the nodes
  
  // account[0] is "0xf901d1..." - let's check if this is already RLP-encoded
  const node0 = ethers.getBytes(proof.accountProof[0]);
  console.log("\nNode0 first byte:", node0[0].toString(16));  // should be 0xf9 (long list)
  
  // This IS already an RLP-encoded node. So ethers.encodeRlp(proof.accountProof)
  // should work - it takes bytes as input for each element...
  // But wait - encodeRlp expects the actual VALUES, not encoded bytes
  // For a bytes element, it would encode it as RLP bytes (with length prefix)
  // But we want to embed the raw RLP-encoded nodes as is
  
  // The issue: we want RLP_list([RLP_node1, RLP_node2])
  // But encodeRlp([hex1, hex2]) gives RLP_list([RLP_bytes(hex1), RLP_bytes(hex2)])
  // i.e., it adds an extra layer of encoding to each node
  
  // Method 3: Manually concatenate the raw bytes with an RLP list header
  const nodeBytes = proof.accountProof.map((n: string) => ethers.getBytes(n));
  const totalLen = nodeBytes.reduce((s: number, b: Uint8Array) => s + b.length, 0);
  console.log("\nTotal raw nodes length:", totalLen);
  
  // What does the contract actually receive in Method 1?
  // decoded1[0] should be bytes  
  console.log("\nChecking decoded1[0] actual bytes:");
  if (Array.isArray(decoded1)) {
    const elem = ethers.getBytes(decoded1[0] as string);
    console.log("elem length:", elem.length);
    console.log("elem first byte:", elem[0].toString(16));
    // If this equals proof.accountProof[0] bytes, then encoding is correct
    console.log("matches original?", JSON.stringify(elem) === JSON.stringify(ethers.getBytes(proof.accountProof[0])));
  }
}

main().catch(console.error);
