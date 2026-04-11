import { ethers } from "hardhat";

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");

  // "Chain A" — score 85 (AA)
  const registryA = await MockScoreRegistry.deploy();
  await registryA.waitForDeployment();
  await registryA.setScore(agentAddr, 85);

  // "Chain B" — score 62 (BBB)
  const registryB = await MockScoreRegistry.deploy();
  await registryB.waitForDeployment();
  await registryB.setScore(agentAddr, 62);

  // "Chain C" — score 0 (unregistered agent, CCC)
  const registryC = await MockScoreRegistry.deploy();
  await registryC.waitForDeployment();
  // no setScore — defaults to 0

  console.log(`AGENT_ADDR=${agentAddr}`);
  console.log(`REGISTRY_A=${await registryA.getAddress()}`);
  console.log(`REGISTRY_B=${await registryB.getAddress()}`);
  console.log(`REGISTRY_C=${await registryC.getAddress()}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
