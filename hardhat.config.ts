import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const config: HardhatUserConfig = {
  solidity: "0.8.17",
  networks: {
    l1: {
      url: "http://127.0.0.1:8545",
    },
    l2: {
      url: "http://127.0.0.1:8546",
    },
  },
};

export default config;
