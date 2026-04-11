import { ethers } from "hardhat";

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
  console.log("blockNumber:", blockNumber);
  console.log("stateRoot:", stateRoot);
  
  // Set state root - this creates a new block
  await oracle.setStateRoot(blockNumber, stateRoot);
  
  // Check what the oracle has stored
  const storedRoot = await oracle.stateRoots(blockNumber);
  console.log("stored stateRoot:", storedRoot);
  console.log("match?", storedRoot === stateRoot);
  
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
  const storageProofRlp = ethers.encodeRlp(proof.storageProof[0].proof);

  console.log("\nCalling verifyAndCacheScore...");
  console.log("registryContract:", await mockScoreRegistry.getAddress());
  console.log("agent:", agentAddr);
  console.log("blockNumber:", blockNumber);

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
    console.log("Error:", e.message);
    // Try to get more info
    if (e.data) console.log("Error data:", e.data);
  }
}

main().catch(console.error);
