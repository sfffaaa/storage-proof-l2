import { ethers } from "hardhat";

async function main() {
  const [owner, agent] = await ethers.getSigners();
  const agentAddr = await agent.getAddress();

  // Deploy MockScoreRegistry
  const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
  const mockScoreRegistry = await MockScoreRegistry.deploy();
  await mockScoreRegistry.waitForDeployment();
  const contractAddress = await mockScoreRegistry.getAddress();

  // Set score for agent
  const score = 85;
  await mockScoreRegistry.setScore(agentAddr, score);

  console.log(`SCORE_REGISTRY_ADDR=${contractAddress}`);
  console.log(`AGENT_ADDR=${agentAddr}`);
  console.log(`SCORE=${score}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
