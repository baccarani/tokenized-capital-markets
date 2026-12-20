# Tokenized Deposits — Phase 1: XYZ Internal Treasury PoC

A proof-of-concept smart contract suite for **tokenized deposits**, modelled on
JP Morgan's deposit-token approach (Kinexys / JPM Coin). It shows how a Canadian
bank can keep its existing core-banking infrastructure and **layer on-chain
finance on top** of it.

## Workspaces

The dashboard includes a collapsible left navigation. **Tokenized Deposits**
(`/`) opens the existing treasury PoC. **Tokenized Bonds** (`/bonds`) is a
separate Canadian Bank A / Canadian Bank B workspace with deployed ERC-3643
bonds, ERC-4337 smart accounts, atomic DvP, collateral financing, and lifecycle
servicing on Sepolia. Private Besu networks and CCIP routing remain pending.
See [the bonds integration notes](docs/tokenized-bonds.md) for terms, deployment,
verification, and the scope of the PoC.

## Deposit scope — Phase 1 only

This PoC is deliberately scoped to the first phase: **internal treasury**.

- **Who transacts:** XYZ internal entities — subsidiaries, branches, treasury
  desks, business units. Large institutional clients are a later phase (the
  registry already carries an `Institutional` entity type for that).
- **Goal:** prove the infrastructure, improve liquidity movement, reduce
  operational friction.

Inter-bank movement, multi-bank netting, and external settlement are **out of
scope** for Phase 1.

## Contracts

| Contract | Responsibility |
|----------|----------------|
| [`EntityRegistry.sol`](contracts/EntityRegistry.sol) | Identity & permissioning. XYZ Treasury onboards entities; tracks status and the `TREASURY_ROLE`. |
| [`DepositToken.sol`](contracts/DepositToken.sol) | Permissioned ERC-20 deposit token (`XYZD`, 2 decimals = CAD cents). Treasury mints against off-chain deposits, redeems on burn, and rebalances liquidity between entities. |

The token reads the registry on every mint, burn, transfer, and rebalance, so
only registered, active entities can ever hold a balance.

### Roles

- **Admin** (`DEFAULT_ADMIN_ROLE`) — deploys the registry, grants/revokes the
  treasury role.
- **XYZ Treasury** (`TREASURY_ROLE`) — onboards entities, mints/burns, and runs
  intraday liquidity rebalancing.
- **XYZ internal entities** — registered accounts that hold and transfer `XYZD`.

## What it demonstrates

- **Prove the infrastructure** — a permissioned deposit token works end-to-end:
  register → mint → transfer → rebalance → burn.
- **Improve liquidity movement** — entities move funds in a single transaction,
  any time; Treasury concentrates idle cash intraday via `rebalance`.
- **Reduce operational friction** — one shared ledger across all entities; every
  state change emits an event carrying a `bytes32` reference to the off-chain
  core-banking record, enabling automated reconciliation.

## Usage

Install dependencies:

```shell
npm install
```

Compile:

```shell
npx hardhat compile
```

Run the tests (`node:test` integration tests via `viem`):

```shell
npx hardhat test
```

Run the end-to-end PoC walkthrough — it registers entities, mints, transfers,
rebalances, redeems, and prints a reconciliation trail:

```shell
npx hardhat run scripts/demo.ts
```

Deploy to a local chain with Ignition (deploys both contracts and grants
`TREASURY_ROLE`):

```shell
npx hardhat ignition deploy ignition/modules/TokenizedDeposits.ts
```

## Deploying to the Sepolia testnet

`hardhat.config.ts` already defines the `sepolia` network. You need two
secrets — an Alchemy RPC URL and a deployment private key.

1. **Alchemy RPC URL** — at `dashboard.alchemy.com`, create an app on chain
   **Ethereum**, network **Ethereum Sepolia**, and copy its HTTPS endpoint
   (`https://eth-sepolia.g.alchemy.com/v2/<YOUR_KEY>`).
2. **Private key** — in MetaMask, create a **new account dedicated to testnet**
   (never one with real funds), and copy its private key from Account details →
   Show private key.
3. **Fund it** — send Sepolia ETH to that account from
   `alchemy.com/faucets/ethereum-sepolia` (~0.1 ETH is plenty).
4. **Store the secrets** in Hardhat's encrypted keystore (prompts for a
   password and the value):

   ```shell
   npx hardhat keystore set SEPOLIA_RPC_URL       # paste the Alchemy URL
   npx hardhat keystore set SEPOLIA_PRIVATE_KEY   # paste the private key
   ```

5. **Deploy:**

   ```shell
   npx hardhat ignition deploy --network sepolia ignition/modules/TokenizedDeposits.ts
   ```

   Record the two printed addresses. The deploying account holds both
   `DEFAULT_ADMIN_ROLE` and `TREASURY_ROLE` — connecting that same MetaMask
   account in the frontend gives it treasury powers.

## Frontend dashboard

[`frontend/`](frontend) is a Next.js app for visualising the PoC: it shows
total supply, the entities table, and the live reconciliation event feed, and
lets you connect MetaMask to register entities, mint, rebalance, burn, and
transfer.

```shell
cd frontend
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

`frontend/.env.local` needs the Alchemy URL (`ALCHEMY_RPC_URL`, server-only —
proxied through `/api/rpc` so it never reaches the browser) and the two
deployed contract addresses. See [`frontend/.env.example`](frontend/.env.example).

## Project layout

```
contracts/EntityRegistry.sol            permissioning / identity
contracts/DepositToken.sol              the XYZD deposit token
ignition/modules/TokenizedDeposits.ts   deployment + role grant
scripts/demo.ts                         end-to-end PoC walkthrough
test/TokenizedDeposits.ts               integration tests
frontend/                               Next.js dashboard (wagmi + viem)
```

Built on Hardhat 3 (Beta), Solidity 0.8.28, OpenZeppelin Contracts v5, `viem`,
and Next.js 16 with `wagmi`.
