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
  console.log("blockNumber:", blockNumber);
  console.log("stateRoot from block:", stateRoot);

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

  console.log("proof.storageHash:", proof.storageHash);
  console.log("proof.balance:", proof.balance);
  console.log("proof.nonce:", proof.nonce);
  console.log("proof.codeHash:", proof.codeHash);
  
  // The issue might be: is the stateRoot from block what we think?
  // Let's manually verify the root hash
  const node0 = ethers.getBytes(proof.accountProof[0]);
  const node0Hash = ethers.keccak256(node0);
  console.log("\nKeccak256(accountProof[0]):", node0Hash);
  console.log("stateRoot matches node0 hash?", node0Hash === stateRoot);
}

main().catch(console.error);
