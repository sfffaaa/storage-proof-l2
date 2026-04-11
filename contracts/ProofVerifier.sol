// SPDX-License-Identifier: MIT
pragma solidity 0.8.17;

import "./StateRootOracle.sol";
import "./lib/StateProofVerifier.sol";
import "solidity-rlp/contracts/RLPReader.sol";

contract ProofVerifier {
    using RLPReader for bytes;
    using RLPReader for RLPReader.RLPItem;

    StateRootOracle public oracle;

    mapping(address => uint256) public verifiedScores;
    mapping(address => uint256) public verifiedAt;

    event ScoreVerified(address indexed agent, uint256 score, uint256 blockNumber);

    constructor(address _oracle) {
        oracle = StateRootOracle(_oracle);
    }

    function verifyAndCacheScore(
        address registryContract,
        address agent,
        uint256 mappingSlot,
        bytes memory accountProofRlp,
        bytes memory storageProofRlp,
        uint256 blockNumber
    ) external returns (uint256 score) {
        bytes32 stateRoot = oracle.stateRoots(blockNumber);
        require(stateRoot != bytes32(0), "state root not found");

        // Calculate storage slot for mapping(address => uint256)
        bytes32 slot = keccak256(abi.encode(agent, mappingSlot));

        // Verify account proof
        StateProofVerifier.Account memory account = StateProofVerifier.extractAccountFromProof(
            keccak256(abi.encodePacked(registryContract)),
            stateRoot,
            accountProofRlp.toRlpItem().toList()
        );
        require(account.exists, "account does not exist");

        // Verify storage proof
        StateProofVerifier.SlotValue memory slotValue = StateProofVerifier.extractSlotValueFromProof(
            keccak256(abi.encodePacked(slot)),
            account.storageRoot,
            storageProofRlp.toRlpItem().toList()
        );
        require(slotValue.exists, "slot does not exist");

        score = slotValue.value;
        verifiedScores[agent] = score;
        verifiedAt[agent] = block.timestamp;

        emit ScoreVerified(agent, score, blockNumber);
    }

    function getCachedScore(address agent) external view returns (uint256) {
        return verifiedScores[agent];
    }
}
