// SPDX-License-Identifier: MIT
pragma solidity 0.8.17;

contract StateRootOracle {
    address public relayer;
    mapping(uint256 => bytes32) public stateRoots;

    event StateRootSet(uint256 indexed blockNumber, bytes32 stateRoot);

    modifier onlyRelayer() {
        require(msg.sender == relayer, "only relayer");
        _;
    }

    constructor(address _relayer) {
        relayer = _relayer;
    }

    function setStateRoot(uint256 blockNumber, bytes32 stateRoot) external onlyRelayer {
        stateRoots[blockNumber] = stateRoot;
        emit StateRootSet(blockNumber, stateRoot);
    }
}
