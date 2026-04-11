import { expect } from "chai";
import { ethers } from "hardhat";
import { encodeProofNodes } from "../lib/rlp-utils";

describe("Storage Proof E2E", function () {
  let mockScoreRegistry: any;
  let oracle: any;
  let verifier: any;
  let owner: any;
  let agent: any;
  let agentAddr: string;

  const MAPPING_SLOT = 0;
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

  async function getProofAndVerify(targetAgent?: string) {
    const targetAddr = targetAgent || agentAddr;

    // Mine a block to ensure state is committed
    await ethers.provider.send("evm_mine", []);

    const blockNumber = await ethers.provider.getBlockNumber();
    const block = await ethers.provider.send("eth_getBlockByNumber", [
      ethers.toQuantity(blockNumber),
      false,
    ]);
    const stateRoot = block.stateRoot;

    await oracle.setStateRoot(blockNumber, stateRoot);

    const storageSlot = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [targetAddr, MAPPING_SLOT]
      )
    );

    const proof = await ethers.provider.send("eth_getProof", [
      await mockScoreRegistry.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);

    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    const tx = await verifier.verifyAndCacheScore(
      await mockScoreRegistry.getAddress(),
      targetAddr,
      MAPPING_SLOT,
      accountProofRlp,
      storageProofRlp,
      blockNumber
    );

    return { tx, blockNumber };
  }

  it("should verify and cache score via storage proof", async function () {
    await getProofAndVerify();
    const cached = await verifier.getCachedScore(agentAddr);
    expect(cached).to.equal(SCORE);
    const verifiedAt = await verifier.verifiedAt(agentAddr);
    expect(verifiedAt).to.be.gt(0);
  });

  it("should emit ScoreVerified event", async function () {
    await ethers.provider.send("evm_mine", []);
    const blockNumber = await ethers.provider.getBlockNumber();
    const block = await ethers.provider.send("eth_getBlockByNumber", [
      ethers.toQuantity(blockNumber),
      false,
    ]);
    await oracle.setStateRoot(blockNumber, block.stateRoot);

    const storageSlot = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [agentAddr, MAPPING_SLOT]
      )
    );
    const proof = await ethers.provider.send("eth_getProof", [
      await mockScoreRegistry.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        MAPPING_SLOT,
        accountProofRlp,
        storageProofRlp,
        blockNumber
      )
    )
      .to.emit(verifier, "ScoreVerified")
      .withArgs(agentAddr, SCORE, blockNumber);
  });

  it("should revert with invalid state root", async function () {
    await ethers.provider.send("evm_mine", []);
    const blockNumber = await ethers.provider.getBlockNumber();
    const fakeRoot = ethers.keccak256(ethers.toUtf8Bytes("fake"));
    await oracle.setStateRoot(blockNumber, fakeRoot);

    const storageSlot = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [agentAddr, MAPPING_SLOT]
      )
    );
    const proof = await ethers.provider.send("eth_getProof", [
      await mockScoreRegistry.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        MAPPING_SLOT,
        accountProofRlp,
        storageProofRlp,
        blockNumber
      )
    ).to.be.reverted;
  });

  it("should revert with no state root set", async function () {
    await ethers.provider.send("evm_mine", []);
    const blockNumber = await ethers.provider.getBlockNumber();

    const storageSlot = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [agentAddr, MAPPING_SLOT]
      )
    );
    const proof = await ethers.provider.send("eth_getProof", [
      await mockScoreRegistry.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockScoreRegistry.getAddress(),
        agentAddr,
        MAPPING_SLOT,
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

    expect(await verifier.getCachedScore(agentAddr)).to.equal(SCORE);
    expect(await verifier.getCachedScore(agent2Addr)).to.equal(42);
  });

  it("should update cache when score changes and is re-verified", async function () {
    await getProofAndVerify();
    expect(await verifier.getCachedScore(agentAddr)).to.equal(SCORE);

    await mockScoreRegistry.setScore(agentAddr, 99);
    await getProofAndVerify();
    expect(await verifier.getCachedScore(agentAddr)).to.equal(99);
  });
});
