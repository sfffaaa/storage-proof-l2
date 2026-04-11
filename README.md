# storage-proof-l2

Trustlessly verify L1 ERC-8004 agent credit scores on L2 using Merkle-Patricia storage proofs.

## How it works

1. **MockScoreRegistry** (Chain A/L1) stores agent credit scores
2. A relayer fetches a Merkle-Patricia storage proof from Chain A
3. **StateRootOracle** (Chain B/L2) stores the verified L1 state root
4. **ProofVerifier** (Chain B/L2) verifies the proof against the state root and caches the result

```
MockScoreRegistry ──proof──→ ProofVerifier
                              ↑
                    StateRootOracle (L1 state root)
```

## Contracts

- `MockScoreRegistry.sol` — Simple score registry for Chain A
- `StateRootOracle.sol` — Stores and updates L1 state roots on Chain B
- `ProofVerifier.sol` — Verifies Merkle-Patricia proofs and caches agent scores

## Scripts

- `deploy-and-set-score.ts` — Deploy MockScoreRegistry and set a score
- `relay.ts` — Fetch and relay a storage proof from Chain A to Chain B
- `deploy-two-chains.ts` — Deploy full two-chain setup

## Development

```bash
npm install
npx hardhat test
```

## Environment Variables

- `SCORE_REGISTRY_ADDR` — Address of deployed MockScoreRegistry on Chain A
- `PROOF_VERIFIER_ADDR` — Address of deployed ProofVerifier on Chain B
- `STATE_ROOT_ORACLE_ADDR` — Address of deployed StateRootOracle on Chain B
