# Tokenized Money & Capital Markets

An experimental platform for exploring **tokenized money and on-chain capital
markets**, built with Solidity contracts and a Next.js dashboard. The goal is
to explore how money, financial instruments, and market workflows can operate
together on programmable infrastructure, from issuance and liquidity management
through trading, settlement, collateral, and lifecycle servicing.

Tokenized deposits and tokenized bonds are the current implementations within
that broader scope. Bonds provide an initial capital-markets use case; the
project's direction extends to other instruments and workflows as they are
developed.

## Project goals

- **Tokenized money and liquidity:** model permissioned money, treasury movements,
  and the cash leg of market transactions.
- **Capital-markets instruments:** explore issuance, ownership, transfer, and
  servicing across financial instruments, starting with bonds.
- **Settlement and collateral:** explore delivery versus payment, financing,
  and coordinated asset and cash movements.
- **Market operations:** connect eligibility, authorization, transaction
  execution, and reconciliation across the lifecycle of a transaction.

These goals describe the broader direction. The workspaces below show what is
implemented today; additional asset classes and integrations remain future work.

## Current implementations

The dashboard has two workspaces, accessible from a collapsible navigation sidebar:

| Workspace | Route | What it demonstrates |
| --- | --- | --- |
| Tokenized Deposits | `/` | Internal treasury entity registration, deposit issuance, transfers, liquidity rebalancing, redemption, and reconciliation. |
| Tokenized Bonds | `/bonds` | Permissioned bond issuance and trading, atomic delivery versus payment (DvP), collateral financing, coupons, redemption, and proceeds allocation records. |

The dashboard targets Ethereum Sepolia. Bank names, cash, and identity
credentials are demonstration data; this PoC does not connect to a production
core-banking system or establish real deposit backing or KYC verification.

### Tokenized deposits

The deposit workspace models internal treasury operations for fictional XYZ
entities. `EntityRegistry` manages entity eligibility and treasury permissions.
`DepositToken` is a permissioned ERC-20 (`XYZD`, two decimals) whose mint, burn,
transfer, and rebalance operations check that participating entities are active.

- **Admin** grants and revokes treasury permissions.
- **Treasury** registers entities, mints and burns tokens, and rebalances liquidity.
- **Registered entities** hold and transfer tokens while active.

Mint, redemption, and rebalance events carry a reference for off-chain
reconciliation. Actual core-banking settlement is outside this implementation.
Institutional onboarding, inter-bank deposit movement, and multi-bank netting
remain outside the deposit workspace's current scope.

### Tokenized bonds

The bonds workspace models two fictional institutions, Canadian Bank A and
Canadian Bank B, on a single Sepolia network:

- **ERC-3643 bonds** enforce identity and eligibility requirements.
- **ERC-4337 smart accounts** sign bank instructions; ERC-7821 batches group calls.
- **Atomic DvP** exchanges escrowed bonds for simulated `dCAD` settlement cash.
- **Collateral financing and servicing** cover funding, repayment, collateral
  claims, annual coupons, maturity redemption, and proceeds allocation records.
- **Sponsored bank actions** use a server-side relayer and a restricted paymaster;
  issuer administration remains operator-paid.

The bank accounts share an operator signer for the demonstration. Independent
institutional custody, private Besu networks, and Chainlink CCIP routing are not
implemented. The settlement cash is separate from the deposit workspace's XYZD.

See [the bonds integration notes](docs/tokenized-bonds.md) for architecture,
deployment, sponsorship setup, workflows, and limitations.

## Getting started

Use Node.js 22.13+ on the Node.js 22 release line used by CI, npm, and a
Sepolia-compatible injected wallet such as MetaMask for dashboard transactions.

From the repository root:

```sh
npm ci
npm --prefix frontend ci
npx hardhat compile
cp frontend/.env.example frontend/.env.local
```

Configure `frontend/.env.local` with your own values:

| Variable | Purpose |
| --- | --- |
| `ALCHEMY_RPC_URL` | Server-only Sepolia RPC endpoint with event history back to the deployment block; requests go through `/api/rpc`. |
| `NEXT_PUBLIC_REGISTRY_ADDRESS` | Public deposit registry contract address. |
| `NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS` | Public deposit token contract address. |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | Deposit deployment block; bounds history queries. |
| `BOND_RELAYER_PRIVATE_KEY` | Server-only relayer signer, required for sponsored bond submissions and configured by the paymaster setup script. |

Bond contract bindings come from
[`frontend/lib/bonds/deployment.json`](frontend/lib/bonds/deployment.json), with a
matching record in [`deployments/bonds-sepolia.json`](deployments/bonds-sepolia.json).
Reuse the existing bond deployment; the deployment script refuses to overwrite
an existing record. See the bonds integration notes before deploying or funding
a paymaster or relayer. Keep deployment RPC credentials and signer keys outside
source code, using Hardhat's encrypted keystore and `configVariable` references
in `hardhat.config.ts`.

Start the dashboard:

```sh
npm --prefix frontend run dev
```

Open [localhost:3000](http://localhost:3000). The connected wallet's on-chain
permissions determine which actions it can perform. See the
[frontend guide](frontend/README.md) for RPC and dashboard details.

## Development and verification

```sh
npm test                    # Contract integration tests
npm run bonds:abis          # Regenerate bond ABIs after contract changes
npm run check               # Contract tests, ABI freshness, frontend lint/tests/build
```

With the configured dashboard running, verify the deployed integrations:

```sh
npm --prefix frontend run check:rpc
npm --prefix frontend run check:bonds
npm --prefix frontend run check:relay
```

These live checks require the configured Sepolia deployments and RPC access;
they are separate from the checks run by CI.

For a local deposit walkthrough or an Ignition deployment to a simulated chain:

```sh
npx hardhat run scripts/demo.ts
npx hardhat ignition deploy ignition/modules/TokenizedDeposits.ts
```

## Confidential information

Keep wallet private keys, recovery phrases, keystore passwords, relayer keys,
and credential-bearing RPC URLs out of source control, documentation, screenshots,
and logs. Local environment files are ignored by Git. Variables prefixed with
`NEXT_PUBLIC_` are exposed to the browser and must contain only public values.

Use fictional entities and synthetic transaction references. Real customer or
employee details, account identifiers, KYC records, bank balances and positions,
core-banking references, internal endpoints, and non-public commercial terms
belong outside this public PoC. Sepolia addresses and transaction hashes are
public on-chain, but mapping them to real institutions or people can reveal
confidential relationships. On-chain entity names, balances, and event data
are publicly readable even when transactions require permission.

If a credential has been committed, treat it as exposed: rotate or replace it;
deleting it from the latest file does not remove it from Git history.

## Project layout

```text
contracts/EntityRegistry.sol            Deposit identity and permissions
contracts/DepositToken.sol              XYZD deposit token
contracts/bonds/                       Bond market, cash, accounts, and paymaster
ignition/modules/TokenizedDeposits.ts   Deposit deployment and treasury role grant
scripts/demo.ts                        Local deposit walkthrough
scripts/deploy-bonds.ts                Sepolia bond deployment
scripts/deploy-bond-paymaster.ts        Sponsor and relayer setup
deployments/bonds-sepolia.json          Public bond deployment record
test/                                  Contract integration tests
frontend/                              Next.js dashboard and API routes
docs/tokenized-bonds.md                 Detailed bond integration guide
```

Built with Hardhat 3, Solidity 0.8.28 for custom contracts, OpenZeppelin
Contracts 5, ERC-3643 release artifacts, Next.js 16, React 19, wagmi, and viem.
This is a testnet proof of concept, not an audited production banking platform.
