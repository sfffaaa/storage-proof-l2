import { expect } from "chai";
import { ethers } from "hardhat";

/**
 * Encode an array of already-RLP-encoded proof nodes into a single RLP list.
 *
 * eth_getProof returns accountProof/storageProof as string[] where each string
 * is an RLP-encoded MPT node. We need to embed them directly as items in an
 * RLP list — NOT re-encode them as bytes (which ethers.encodeRlp would do).
 *
 * The contract does: proofRlp.toRlpItem().toList() which expects a flat RLP
 * list containing the raw RLP-encoded nodes back-to-back.
 */
function encodeProofNodes(nodes: string[]): string {
  const nodeBytes = nodes.map((n) => ethers.getBytes(n));
  const totalLen = nodeBytes.reduce((s, b) => s + b.length, 0);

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

describe("Storage Proof E2E", function () {
  let mockMCS: any;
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

    const MockMCS = await ethers.getContractFactory("MockMCS");
    mockMCS = await MockMCS.deploy();

    const Oracle = await ethers.getContractFactory("StateRootOracle");
    oracle = await Oracle.deploy(await owner.getAddress());

    const Verifier = await ethers.getContractFactory("ProofVerifier");
    verifier = await Verifier.deploy(await oracle.getAddress());

    await mockMCS.setScore(agentAddr, SCORE);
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
      await mockMCS.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);

    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    const tx = await verifier.verifyAndCacheScore(
      await mockMCS.getAddress(),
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
      await mockMCS.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockMCS.getAddress(),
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
      await mockMCS.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockMCS.getAddress(),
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
      await mockMCS.getAddress(),
      [storageSlot],
      ethers.toQuantity(blockNumber),
    ]);
    const accountProofRlp = encodeProofNodes(proof.accountProof);
    const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

    await expect(
      verifier.verifyAndCacheScore(
        await mockMCS.getAddress(),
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
    await mockMCS.setScore(agent2Addr, 42);

    await getProofAndVerify();
    await getProofAndVerify(agent2Addr);

    expect(await verifier.getCachedScore(agentAddr)).to.equal(SCORE);
    expect(await verifier.getCachedScore(agent2Addr)).to.equal(42);
  });

  it("should update cache when score changes and is re-verified", async function () {
    await getProofAndVerify();
    expect(await verifier.getCachedScore(agentAddr)).to.equal(SCORE);

    await mockMCS.setScore(agentAddr, 99);
    await getProofAndVerify();
    expect(await verifier.getCachedScore(agentAddr)).to.equal(99);
  });
});
