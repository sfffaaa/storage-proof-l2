// SPDX-License-Identifier: MIT
pragma solidity 0.8.17;

contract MockScoreRegistry {
    mapping(address => uint256) public scores;

    event ScoreSet(address indexed agent, uint256 score);

    function setScore(address agent, uint256 score) external {
        scores[agent] = score;
        emit ScoreSet(agent, score);
    }
}
