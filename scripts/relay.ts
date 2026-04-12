import { ethers } from "hardhat";
import { encodeProofNodes } from "../lib/rlp-utils";
import { SCORES_MAPPING_SLOT } from "../lib/constants";

async function main() {
  const L1_URL = "http://127.0.0.1:8545";
  const L2_URL = "http://127.0.0.1:8546";

  const l1Provider = new ethers.JsonRpcProvider(L1_URL);
  const l2Provider = new ethers.JsonRpcProvider(L2_URL);

  // Addresses — set after deployment
  const SCORE_REGISTRY_ADDR = process.env.SCORE_REGISTRY_ADDR!;
  const ORACLE_ADDR = process.env.ORACLE_ADDR!;
  const VERIFIER_ADDR = process.env.VERIFIER_ADDR!;
  const AGENT_ADDR = process.env.AGENT_ADDR!;
  const MAPPING_SLOT = SCORES_MAPPING_SLOT;

  // 1. Get latest block and state root from Chain A
  const block = await l1Provider.getBlock("latest");
  if (!block) throw new Error("failed to get block");
  const blockNumber = block.number;

  const fullBlock = await l1Provider.send("eth_getBlockByNumber", [
    ethers.toQuantity(blockNumber),
    false,
  ]);
  const stateRoot = fullBlock.stateRoot;
  console.log(`Block ${blockNumber}, stateRoot: ${stateRoot}`);

  // 2. Push state root to Chain B Oracle
  const l2Signer = await l2Provider.getSigner(0);
  const oracle = new ethers.Contract(
    ORACLE_ADDR,
    ["function setStateRoot(uint256,bytes32) external"],
    l2Signer
  );
  const tx1 = await oracle.setStateRoot(blockNumber, stateRoot);
  await tx1.wait();
  console.log("State root pushed to Oracle");

  // 3. Get proof from Chain A
  const storageSlot = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["address", "uint256"],
      [AGENT_ADDR, MAPPING_SLOT]
    )
  );

  const proof = await l1Provider.send("eth_getProof", [
    SCORE_REGISTRY_ADDR,
    [storageSlot],
    ethers.toQuantity(blockNumber),
  ]);
  console.log(`Score value from proof: ${BigInt(proof.storageProof[0].value)}`);

  // 4. Encode proofs as RLP and send to Chain B Verifier
  const accountProofRlp = encodeProofNodes(proof.accountProof);
  const storageProofRlp = encodeProofNodes(proof.storageProof[0].proof);

  const verifier = new ethers.Contract(
    VERIFIER_ADDR,
    [
      "function verifyAndCacheScore(address,address,uint256,bytes,bytes,uint256) external returns (uint256)",
    ],
    l2Signer
  );

  const tx2 = await verifier.verifyAndCacheScore(
    SCORE_REGISTRY_ADDR,
    AGENT_ADDR,
    MAPPING_SLOT,
    accountProofRlp,
    storageProofRlp,
    blockNumber
  );
  const receipt = await tx2.wait();
  console.log(`Proof verified on Chain B! Gas used: ${receipt?.gasUsed}`);

  // 5. Read cached score
  const cachedScore = await verifier.verifiedScores(AGENT_ADDR);
  console.log(`Cached score for ${AGENT_ADDR}: ${cachedScore}`);
}

main().catch(console.error);
