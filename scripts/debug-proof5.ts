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

  const accountProofRlp = ethers.encodeRlp(proof.accountProof);
  
  // Manually simulate what the contract does:
  // 1. accountProofRlp.toRlpItem() - parse as single RLP item
  // 2. .toList() - decode as list
  // This gives us RLPItem[] where each item is a node
  
  // Let's decode what we're sending:
  const decoded = ethers.decodeRlp(accountProofRlp);
  console.log("decoded is array?", Array.isArray(decoded));
  console.log("decoded length:", Array.isArray(decoded) ? decoded.length : 'N/A');
  
  if (Array.isArray(decoded)) {
    for (let i = 0; i < decoded.length; i++) {
      const nodeBytes = ethers.getBytes(decoded[i] as string);
      const nodeHash = ethers.keccak256(nodeBytes);
      console.log(`\nNode ${i}:`);
      console.log("  length:", nodeBytes.length);
      console.log("  first byte:", nodeBytes[0].toString(16));
      console.log("  hash:", nodeHash);
      
      // Try to decode this node as RLP
      try {
        const nodeDecoded = ethers.decodeRlp(decoded[i] as string);
        console.log("  decoded as RLP list?", Array.isArray(nodeDecoded));
        if (Array.isArray(nodeDecoded)) {
          console.log("  node list length:", nodeDecoded.length);
        }
      } catch(e) {
        console.log("  not an RLP list");
      }
    }
  }
  
  // Compare i=0: rootHash (stateRoot) vs keccak256(node0)
  if (Array.isArray(decoded)) {
    const node0 = ethers.getBytes(decoded[0] as string);
    const node0hash = ethers.keccak256(node0);
    console.log("\nstateRoot:", stateRoot);
    console.log("keccak256(decoded[0]):", node0hash);
    console.log("match?", node0hash === stateRoot);
  }
}

main().catch(console.error);
