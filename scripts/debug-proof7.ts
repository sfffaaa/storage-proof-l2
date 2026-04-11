import { ethers } from "hardhat";

function encodeProofNodes(nodes: string[]): string {
  // Each node is already RLP-encoded bytes - embed them directly in an RLP list
  const nodeBytes = nodes.map(n => ethers.getBytes(n));
  const totalLen = nodeBytes.reduce((s: number, b: Uint8Array) => s + b.length, 0);
  
  // Build RLP list header
  let header: Uint8Array;
  if (totalLen < 56) {
    header = new Uint8Array([0xc0 + totalLen]);
  } else {
    const lenBytes: number[] = [];
    let len = totalLen;
    while (len > 0) {
      lenBytes.unshift(len & 0xff);
      len >>= 8;
    }
    header = new Uint8Array([0xf7 + lenBytes.length, ...lenBytes]);
  }
  
  const result = new Uint8Array(header.length + totalLen);
  result.set(header, 0);
  let offset = header.length;
  for (const nb of nodeBytes) {
    result.set(nb, offset);
    offset += nb.length;
  }
  
  return ethers.hexlify(result);
}

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
  const mockScoreRegistry = await MockScoreRegistry.deploy();

  const Oracle = await ethers.getContractFactory("StateRootOracle");
  const oracle = await Oracle.deploy(await owner.getAddress());

  const Verifier = await ethers.getContractFactory("ProofVerifier");
  const verifier = await Verifier.deploy(await oracle.getAddress());

  await mockScoreRegistry.setScore(agentAddr, 85);

  await ethers.provider.send("evm_mine", []);
  const blockNumber = await ethers.provider.getBlockNumber();
  
  const block = await ethers.provider.send("eth_getBlockByNumber", [
    ethers.toQuantity(blockNumber), false,
  ]);
  const stateRoot = block.stateRoot;
  
  await oracle.setStateRoot(blockNumber, stateRoot);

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

  // Use our custom encoding
  const accountProofRlp = encodeProofNodes(proof.accountProof);
  const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

  console.log("Calling with custom encoding...");
  try {
    const result = await verifier.verifyAndCacheScore.staticCall(
      await mockScoreRegistry.getAddress(),
      agentAddr,
      0,
      accountProofRlp,
      storageProofRlp,
      blockNumber
    );
    console.log("Success! Score:", result.toString());
  } catch (e: any) {
    console.log("Error:", e.message.substring(0, 200));
  }
}

main().catch(console.error);
