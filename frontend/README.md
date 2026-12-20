# XYZ Tokenized Deposits — Frontend

Next.js dashboard for the Phase 1 tokenized-deposits PoC. It visualises total
supply, the registered entities and their balances, and the live
reconciliation event feed, and lets you connect MetaMask to register entities,
mint, rebalance, burn, and transfer `XYZD`.

## Setup

```shell
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

`.env.local` needs:

- `ALCHEMY_RPC_URL` — server-only; chain reads are proxied through `/api/rpc`
  so the key never reaches the browser. The endpoint must retain event logs
  back to the deployment block and support ranges of 30,000 blocks. The
  public Sepolia endpoint `https://rpc.sepolia.ethpandaops.io` supports these
  historical reads. Public endpoints can change their limits or prune history;
  `pruned history unavailable` requires switching to a provider that retains it.
- `NEXT_PUBLIC_REGISTRY_ADDRESS` / `NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS` — from
  the Hardhat Ignition deployment.
- `NEXT_PUBLIC_DEPLOY_BLOCK` — the deployment block, used as the start of the
  entity and activity history. Set it to avoid scanning blocks before deployment.

See the repo root `README.md` for deploying the contracts to Sepolia.

## How it works

- **Reads** go through `app/api/rpc/route.ts`, a JSON-RPC proxy to the configured
  Sepolia provider.
- **Writes** are signed by the user's injected wallet (MetaMask) via `wagmi`.
- Entity and activity history is read in pages of at most 30,000 blocks, with
  a fixed latest-block snapshot, to stay within the RPC provider's range limit
  as the chain grows. Each page fetches all event types for its contract.
- Action panels are gated by the connected account's on-chain role
  (`TREASURY_ROLE` vs. a registered entity).

Built with Next.js 16, `wagmi`, `viem`, and Tailwind CSS.
