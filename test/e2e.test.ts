import { expect } from "chai";
import { ethers } from "hardhat";
import { encodeProofNodes } from "../lib/rlp-utils";
import { SCORES_MAPPING_SLOT } from "../lib/constants";

describe("Storage Proof E2E", function () {
  let mockScoreRegistry: any;
  let oracle: any;
  let verifier: any;
  let owner: any;
  let agent: any;
  let agentAddr: string;

  const SCORE = 85;

  beforeEach(async function () {
    [owner, agent] = await ethers.getSigners();
    agentAddr = await agent.getAddress();

    const MockScoreRegistry = await ethers.getContractFactory("MockScoreRegistry");
    mockScoreRegistry = await MockScoreRegistry.deploy();

    const Oracle = await ethers.getContractFactory("StateRootOracle");
    oracle = await Oracle.deploy(await owner.getAddress());

    const Verifier = await ethers.getContractFactory("ProofVerifier");
    verifier = await Verifier.deploy(await oracle.getAddress());

    await mockScoreRegistry.setScore(agentAddr, SCORE);
  });

  async function fetchProof(targetAddr: string) {
    await ethers.provider.send("evm_mine", []);
    const blockNumber = await ethers.provider.getBlockNumber();
    const block = await ethers.provider.send("eth_getBlockByNumber", [
      ethers.toQuantity(blockNumber),
      false,
    ]);
    const stateRoot = block.stateRoot;

    const storageSlot = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [targetAddr, SCORES_MAPPING_SLOT]
      )
    );
    const proof = await ethers.provider.send("eth_getProof", [
      await mockScoreRegistry.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);

    return {
      blockNumber,
      stateRoot,
      accountProofRlp: encodeProofNodes(proof.accountProof),
      storageProofRlp: encodeProofNodes(proof.storageProof[0].proof),
    };
  }

  async function getProofAndVerify(targetAgent?: string) {
    const targetAddr = targetAgent || agentAddr;
    const { blockNumber, stateRoot, accountProofRlp, storageProofRlp } = await fetchProof(targetAddr);
    await oracle.setStateRoot(blockNumber, stateRoot);
    const tx = await verifier.verifyAndCacheScore(
      await mockScoreRegistry.getAddress(),
      targetAddr,
      SCORES_MAPPING_SLOT,
      accountProofRlp,
      storageProofRlp,
      blockNumber
    );
    return { tx, blockNumber };
  }

  it("should verify and cache score via storage proof", async function () {
    await getProofAndVerify();
    const cached = await verifier.verifiedScores(agentAddr);
    expect(cached).to.equal(SCORE);
    const verifiedAt = await verifier.verifiedAt(agentAddr);
    expect(verifiedAt).to.be.gt(0);
  });

  it("should emit ScoreVerified event", async function () {
    const { blockNumber, stateRoot, accountProofRlp, storageProofRlp } = await fetchProof(agentAddr);
    await oracle.setStateRoot(blockNumber, stateRoot);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        SCORES_MAPPING_SLOT,
        accountProofRlp,
        storageProofRlp,
        blockNumber
      )
    )
      .to.emit(verifier, "ScoreVerified")
      .withArgs(agentAddr, SCORE, blockNumber);
  });

  it("should revert with invalid state root", async function () {
    const { blockNumber, accountProofRlp, storageProofRlp } = await fetchProof(agentAddr);
    const fakeRoot = ethers.keccak256(ethers.toUtf8Bytes("fake"));
    await oracle.setStateRoot(blockNumber, fakeRoot);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        SCORES_MAPPING_SLOT,
        accountProofRlp,
        storageProofRlp,
        blockNumber
      )
    ).to.be.reverted;
  });

  it("should revert with no state root set", async function () {
    const { blockNumber, accountProofRlp, storageProofRlp } = await fetchProof(agentAddr);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        SCORES_MAPPING_SLOT,
        accountProofRlp,
        storageProofRlp,
        blockNumber
      )
    ).to.be.revertedWith("state root not found");
  });

  it("should cache scores for multiple agents independently", async function () {
    const [, , agent2] = await ethers.getSigners();
    const agent2Addr = await agent2.getAddress();
    await mockScoreRegistry.setScore(agent2Addr, 42);

    await getProofAndVerify();
    await getProofAndVerify(agent2Addr);

    expect(await verifier.verifiedScores(agentAddr)).to.equal(SCORE);
    expect(await verifier.verifiedScores(agent2Addr)).to.equal(42);
  });

  it("should update cache when score changes and is re-verified", async function () {
    await getProofAndVerify();
    expect(await verifier.verifiedScores(agentAddr)).to.equal(SCORE);

    await mockScoreRegistry.setScore(agentAddr, 99);
    await getProofAndVerify();
    expect(await verifier.verifiedScores(agentAddr)).to.equal(99);
  });
});
