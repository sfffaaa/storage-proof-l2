import { ethers } from "hardhat";

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
  const mockScoreRegistry = await MockScoreRegistry.deploy();
  await mockScoreRegistry.setScore(agentAddr, 85);

  // Get a block BEFORE setting the state root
  await ethers.provider.send("evm_mine", []);
  const blockNumber = await ethers.provider.getBlockNumber();
  
  const block = await ethers.provider.send("eth_getBlockByNumber", [
    ethers.toQuantity(blockNumber), false,
  ]);
  const stateRoot = block.stateRoot;
  console.log("blockNumber:", blockNumber);
  console.log("stateRoot:", stateRoot);

  // Get proof for that block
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

  // Verify that proof.accountProof[0] hash == stateRoot
  const node0hash = ethers.keccak256(ethers.getBytes(proof.accountProof[0]));
  console.log("node0hash:", node0hash);
  console.log("equals stateRoot?", node0hash === stateRoot);
  
  // Now check: does the proof match the CURRENT block state root?
  const currentBlockNumber = await ethers.provider.getBlockNumber();
  const currentBlock = await ethers.provider.send("eth_getBlockByNumber", [
    ethers.toQuantity(currentBlockNumber), false,
  ]);
  console.log("\ncurrentBlockNumber:", currentBlockNumber);
  console.log("currentBlock.stateRoot:", currentBlock.stateRoot);
  console.log("same as proof block?", currentBlock.stateRoot === stateRoot);
  
  // The proof accountProof root should match the block's state root
  // for which the proof was requested
  console.log("\nProof info:");
  console.log("proof.stateRoot? (may not exist):", (proof as any).stateRoot);
}

main().catch(console.error);
