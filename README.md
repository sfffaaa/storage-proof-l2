# Storage Proof L2

Trustlessly verify L1 ERC-8004 MCS credit scores on L2 using Merkle-Patricia storage proofs.

## How It Works

1. **MockMCS** (Chain A/L1) stores agent credit scores
2. **Relayer** reads `eth_getProof` from Chain A and pushes state root + proof to Chain B
3. **ProofVerifier** (Chain B/L2) verifies the Merkle-Patricia proof on-chain and caches the result

No oracle needed — verification is purely mathematical (hash chain validation).

## Quick Start

```bash
npm install
npx hardhat compile
npx hardhat test
```

## Dual-Chain Mode (manual)

Terminal 1: `npm run node:l1`
Terminal 2: `npm run node:l2`
Terminal 3: Deploy contracts, then run relayer script

## Architecture

```
Chain A (L1)          Chain B (L2)
MockMCS ──proof──→ ProofVerifier
                   ↑ reads stateRoot
                   StateRootOracle ←── Relayer pushes
```

## MPT Verifier

Forked from [LimeChain/extractoor-contracts](https://github.com/LimeChain/extractoor-contracts) (MIT, derived from Lido).

## Path to Production (Base)

1. Replace StateRootOracle with EIP-4788 precompile reads
2. Point Chain A RPC to Ethereum mainnet/Sepolia
3. Point Chain B RPC to Base mainnet/Sepolia
4. ProofVerifier and MPT libs need zero changes
