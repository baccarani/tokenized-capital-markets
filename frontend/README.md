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
  back to the deployment block and support historical `eth_getLogs`. Reads use
  at most 10,000 blocks and split further on explicit block-range limit errors.
  Public endpoints can change their limits or prune history;
  `pruned history unavailable` requires switching to a provider that retains it.
- `NEXT_PUBLIC_REGISTRY_ADDRESS` / `NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS` — from
  the Hardhat Ignition deployment.
- `NEXT_PUBLIC_DEPLOY_BLOCK` — the deployment block, used as the start of the
  entity and activity history. Set it to avoid scanning blocks before deployment.

See the repo root `README.md` for deploying the contracts to Sepolia.

## How it works

- **Reads** go through `app/api/rpc/route.ts`, a JSON-RPC proxy to the configured
  Sepolia provider.
- The proxy paces requests and retries explicit read-only rate-limit responses
  with bounded backoff. It does not retry submitted transactions. A cold full
  deposit-history scan can take a few minutes on an unindexed public provider.
- **Writes** are signed by the user's injected wallet (MetaMask) via `wagmi`.
- Entity and activity history is read in pages of at most 10,000 blocks, with
  a fixed latest-block snapshot, to stay within the RPC provider's range limit
  as the chain grows. Each page fetches all event types for its contract.
- Explicit range-limit rejections split into smaller requests. Other errors
  fail the history read rather than silently showing incomplete data.
- Action panels are gated by the connected account's on-chain role
  (`TREASURY_ROLE` vs. a registered entity).

Built with Next.js 16, `wagmi`, `viem`, and Tailwind CSS.

## Required verification

Use Node.js 22.13+ (or a newer supported version) for the TypeScript test runner.

```sh
npm run check      # zero-warning lint, history regression tests, production build
# With the app running and .env.local configured:
npm run check:rpc  # real Sepolia supply + full entity/activity history via /api/rpc
```

The repository's GitHub Actions workflow runs the root `npm run check` on pushes
and pull requests, including contract tests, bond ABI freshness, and frontend
lint/tests/build. Live provider verification remains a separate required local
step because it needs the configured running app and deployment.

The regression tests enforce the 10,000-block inclusive range limit, boundary
coverage, complete ordered results, bounded concurrency, smaller provider limits,
and propagation of non-range errors. The live RPC check must fail if the real
proxy, network, deployed contracts, or any history page fails.

Build success is not runtime verification. Before reporting dashboard work done,
wait for the entities table, balances, and reconciliation trail to finish loading
in the browser; inspect errors; exercise both navigation routes and collapse;
and confirm treasury dropdowns contain loaded entities when a treasury wallet is
connected. Do not request or sign a transaction just to test navigation or reads.
Record any unverified wallet state explicitly. Repeat the live check when
changing RPC providers or deployment configuration.

## Bond gas sponsorship

The bonds overview explains ERC-3643 (eligibility), ERC-4337 (bank accounts),
ERC-7821 (grouped calls), and the deployed paymaster (network-fee sponsorship).
Covered bank actions require one wallet signature and are submitted by
`/api/bonds/relay`. The signing wallet needs no ETH for those actions. Issuer
maintenance remains operator-paid and is labelled separately.

The server-only `BOND_RELAYER_PRIVATE_KEY` is configured by the Sepolia paymaster
setup script. Never prefix it with `NEXT_PUBLIC_` or include it in a manifest.
The relayer accepts only validated signed operations for the deployed bank
accounts and sponsor; its paymaster independently restricts protocols,
approvals, and cost. See `docs/tokenized-bonds.md` at the repository root.
