# Canadian bank tokenized bonds PoC

The `/bonds` workspace implements the supplied reference using **Canadian Bank A**
and **Canadian Bank B**. The first deployment uses Sepolia. Separate private Besu
networks and Chainlink CCIP routing remain pending and are labelled that way in
both the UI and deployment manifest.

## Deployed architecture

- **ERC-3643**: unmodified `@erc3643org/erc-3643@4.1.3` Token, IdentityRegistry,
  IdentityRegistryStorage, ClaimTopicsRegistry, TrustedIssuersRegistry, and
  ModularCompliance, plus the release's ONCHAINID Identity and ClaimIssuer.
- **ERC-4337**: two OpenZeppelin-based `BankBondAccount` contracts, using the
  canonical v0.8 EntryPoint on Sepolia. Calls are signed as ERC-4337 EIP-712 user
  operations and submitted through `EntryPoint.handleOps`.
- **Execution**: OpenZeppelin ERC-7821 atomic batches. Only the signer,
  EntryPoint, or the account itself can execute. Batches contain at most eight
  calls, zero native-currency transfers, and only explicitly allowed protocols.
- **Settlement**: `BondMarket` holds offered bonds in escrow. Acceptance sends
  the buyer's cash to the seller and bonds to the buyer in one transaction.
  Eligibility or payment failure reverts both legs, including the approval batch.
- **Cash**: a separate `BondSettlementCash` ERC-20 (`dCAD`, two decimals).
  This is simulated testnet cash. The existing XYZD deposit contracts are untouched.

The v4 ERC-3643 source pins Solidity 0.8.17. `BondArtifactFactory` deploys the
published release creation bytecode, calls its initializer, and transfers
ownership to the operator **in one transaction**. This avoids both changing the
upstream source/compiler and leaving deployed tokens uninitialized. These are
standalone, non-proxy deployments. The factory records the creation-code hash.

The custom contracts use Solidity 0.8.28 and OpenZeppelin 5.6.1. Local integration
tests deploy the published `@account-abstraction/contracts@0.8.0` EntryPoint
artifact; Sepolia reuses the canonical address after checking deployed code.

## Contract count and reuse

The UI inventory has 17 current dependency addresses, not 17 bond tokens or 17
new deployments per issue. It includes the pre-existing canonical EntryPoint.
The supported standards do not prescribe this exact address count.

| Contracts | Count | Standard / role |
| --- | --- | --- |
| Token, compliance, identity registry/storage, claim topics and trusted issuers | 6 | ERC-3643 T-REX suite; token is also ERC-20 compatible |
| Two bank accounts, EntryPoint, paymaster | 4 | ERC-4337; ERC-7821 batching is inherited inside each bank account |
| Bank A, Bank B and escrow identities, plus claim issuer | 4 | ONCHAINID identities based on ERC-734/735; claim issuer extends that implementation |
| Demo cash | 1 | ERC-20 |
| Settlement and servicing | 1 | Custom application contract, not a separate ERC standard |
| Artifact deployment factory | 1 | Custom setup helper, not part of trade execution |

The current series has four series-bound contracts: token, compliance, market
and paymaster. The other 13 addresses are shared, reusable or deployment-only.
The manual-issuance migration already reused the bank accounts, cash, eligibility
registries, identities, EntryPoint and factory rather than deploying all 17 again.

For further issues, keep platform contracts and bank identities stable; share
registries only when governance, required claims and trusted issuers agree.
Retain independent token balances, compliance configuration and lifecycle state
for each issue. The current paymaster hardcodes its token, cash and market, so
it cannot sponsor a new series without replacement. A future bounded,
governance-controlled multi-series paymaster could allow each new issue to need
only its token, compliance and market, assuming the same platform and identities.
That change is a design proposal, not deployed functionality.

A deployment factory can make setup repeatable and atomic; it does not remove
the underlying contracts. Proxies or clones can share implementation code and
reduce deployment bytecode costs, but still have separate addresses and add
implementation/governance dependencies. They should not be presented as an
automatic way to reduce the address count. Merging contracts requires a different
implementation and a fresh correctness/security review; this UI change does not
alter the deployed suite or its authorization model.

Sources: [ERC-3643 specification](https://eips.ethereum.org/EIPS/eip-3643),
[T-REX suite](https://erc-3643.github.io/documentation/docs/suite/),
[shared identity registries](https://erc-3643.github.io/documentation/docs/suite/identity-registry/),
[ERC-4337](https://eips.ethereum.org/EIPS/eip-4337),
[ERC-7821](https://eips.ethereum.org/EIPS/eip-7821),
and [ONCHAINID interfaces](https://docs.onchainid.com/docs/developers/contracts/).

## Initial issue

| Term | Value |
| --- | --- |
| Bond | Canadian Tokenized Bond / CABOND |
| Units / face | 10,000 whole bonds / CAD 1,000 each |
| Notional | CAD 10,000,000 |
| Coupon | 4.23% fixed, annually |
| Maturity | Five 365-day periods from the issuance block timestamp |
| Bank B starting cash | CAD 10,000,000 simulated dCAD |
| Bank A coupon reserve | CAD 2,115,000 simulated dCAD, covering five full coupons |

Deployment leaves zero supply and no orders. In the UI, Bank A explicitly reviews
and signs **Issue bonds as Bank A**. A sponsored ERC-4337 operation atomically
issues 10,000 bonds, approves escrow, and opens the 30-day primary offer. Only
then does the UI reveal Bank B's acceptance step. Issuance is one-shot; a failed
offer rolls back minting as well. Bank A's smart account or the issuer owner can
call `issue()`; the paymaster sponsors issuance only from Bank A.
Both bank accounts have separate addresses, identities, balances, nonces,
and gas deposits. They deliberately share the existing testnet operator signer
for this two-bank demonstration. This does not provide independent institutional
custody, multisignature authorization, or recovery.

Only the market is a token agent after setup. It controls the initial issue and
redemption. The token owner retains upstream governance powers and can change
agents or identity/compliance configuration. Identity claims are synthetic PoC
credentials, not actual KYC attestations. Topic 1 and a trusted claim issuer are
required for both banks and the settlement escrow; an entry alone is insufficient.

## Workflows

1. **Issuance / secondary trading**: an account offers whole bonds to the other
   bank at an explicit unit price. Approve + escrow is atomic; buyer acceptance
   atomically approves payment and executes DvP. Sellers can cancel open orders;
   expired orders can be released. Orders expire before maturity.
2. **Repo-style financing**: the borrower escrows bonds, the lender explicitly
   funds principal, and repayment returns collateral. After the deadline only
   the lender can claim funded collateral. Unfunded offers can be cancelled.
   This is a simple collateralized-financing model without margin calls or
   title-transfer repo/legal-documentation machinery.
3. **Coupons**: issuer-triggered payments become callable annually. The payment
   transaction is the record-date snapshot. Escrowed positions belong to their
   seller/borrower until settlement/default. Bank A retains its own entitlement;
   Bank B receives its portion from Bank A. This is a two-bank servicing model;
   unexpected other holders cause an explicit revert. Historical snapshots,
   floating-rate resets, and automatic keeper execution are not implemented.
4. **Redemption**: after maturity and all five coupon periods, holders burn bonds
   and receive principal atomically. Bank A must have funded and authorized the
   cash reserve. The UI authorizes servicing from Bank A's smart account.
5. **Proceeds**: the issuer records programme references and amounts capped at
   issue notional. These are allocation records, not cash transfers or proof of
   off-chain spending. No specific defence project is financed by this testnet.

CCIP does not turn two independent networks into a single atomic transaction.
A future two-network deployment needs source locking, authenticated destination
messages, replay protection, supply reconciliation, timeout/recovery policy,
and destination-local settlement. None is presented as operational in this PoC.

## Deployment and verification

From the repository root:

```sh
npm ci
npm --prefix frontend ci
npx hardhat compile
npm run bonds:abis
npx hardhat run scripts/deploy-bonds.ts --network sepolia
npm run check
```

The deployment script requires Sepolia, a funded configured operator, and the
canonical EntryPoint. It refuses to create another suite when a deployment
record exists. Public deployment data is written to
`deployments/bonds-sepolia.json` and `frontend/lib/bonds/deployment.json`.
The latter drives the UI. No deployment private key is put in the frontend.

The previous already-issued Sepolia series is preserved in
`deployments/bonds-sepolia-issued-<market>.json`. The explicit one-time migration
`scripts/prepare-unissued-bonds.ts` creates a fresh token, compliance contract,
market and paymaster while reusing the bank accounts, demo cash and eligibility
registries. It never mints or stages an order, checkpoints setup transactions,
and refuses to replace a series already configured for manual issuance.

With the app running:

```sh
npm --prefix frontend run check:bonds
npm --prefix frontend run check:relay
npm --prefix frontend run check:rpc
```

`check:bonds` checks code, reconciled holdings, all three verified identities,
account ownership/EntryPoint, sponsor and relayer funding, a confirmed sponsored
execution receipt, and complete market logs through the app's actual `/api/rpc` proxy.
An unissued series must have zero supply, zero orders and no issuance/trading
events; the constructor's ownership event is expected.
`check:rpc` independently verifies the original deposit dashboard.

## Sponsored gas and the simpler UI

The user signs the bank instruction once. `POST /api/bonds/relay` verifies the
signature against the actual bank signer and canonical EntryPoint operation
hash, checks the nonce and bounded gas envelope, simulates the paymaster policy
and bank batch, then submits `handleOps` with the platform relayer. The platform
relayer pays submission gas; `BondPaymaster` sponsors execution from its
EntryPoint deposit. The signing wallet and bank prefund are not charged.

The paymaster sponsors only the two bank accounts, zero-value ERC-7821 batches,
market actions, and bounded token/cash approvals to the market. It caps prefund
cost at 0.005 ETH per operation, can be paused by its owner, and rejects other
protocols/spenders. A sponsor still pays gas when an authorized operation fails
execution. Issuer-only coupon payments and allocation-register updates remain
operator-paid administration; sponsorship is not advertised for these calls.

The relayer serializes operations in one server process, admits one pending
operation per bank, and limits authenticated submissions to six per minute per
bank. A bounded receipt cache makes immediate retries idempotent. A scaled
multi-instance deployment needs persistent nonce/idempotency coordination.
Its dedicated key is server-only in git-ignored `frontend/.env.local`
(`BOND_RELAYER_PRIVATE_KEY`, mode 0600), never in a public manifest or browser
bundle. Public manifests contain its address only.

Configure sponsorship on the existing suite without redeploying the bonds:

```sh
npx hardhat run scripts/deploy-bond-paymaster.ts --network sepolia
npx hardhat run scripts/verify-bond-sponsorship.ts --network sepolia
```

Setup funds a 0.04 ETH sponsor deposit, a 0.005 ETH one-day stake, and the
separate relayer with 0.015 ETH, all on Sepolia. Verification sends a zero
approval through the actual app API: no bond/cash positions change, the signing
wallet's ETH and bank prefund stay unchanged, and the sponsor deposit falls by
exactly the receipt's `actualGasCost`. Its receipt is stored as `sponsoredProofTx`.
An immediate duplicate request must reuse that receipt.
For an unissued series, verification first simulates the complete sponsored
issuance batch on Sepolia without sending it, so the actual issuance remains
available to the user in the app.

The UI opens with full-width bond terms, a three-step settlement flow, and the next action.
The numbered walkthrough starts with Bank A issuing and offering the bonds, then
Bank B accepting, atomic bond/cash settlement, and later coupons and maturity
redemption. Acceptance and settlement (steps 2–3) complete in the same transaction;
eligibility checks run within token operations rather than as a separate bank action.
Each step highlights its supporting groups. Map badges count contracts per group;
the total remains 17. Selecting a group switches to inspection, with a return to
step 1 available to resume the walkthrough.
The relationship map below connects bank instructions to settlement, bond ownership,
cash and investor eligibility. Selecting a group highlights its connections and
explains its business role; the account and eligibility groups also show their
internal handoffs. These are business-level dependencies, not an exhaustive EVM
call trace. Six groups (including the setup-only factory) account for every one
of the 17 current addresses exactly once. Address details open on demand, filtered
to a group or as the full inventory, rather than occupying a permanent side column.
Trading, collateral, servicing, addresses, receipts, and sponsor maintenance open
on demand. “How it works” explicitly explains ERC-3643, ERC-4337, ERC-7821,
and the paymaster. Sponsor availability checks both live funding and relayer
configuration; bank actions fail closed when unavailable.

The UI checks the `UserOperationEvent.success` flag, not only transaction status.
Execution gas is estimated against the bank account itself. The submitted bundle
also reserves gas for EntryPoint validation and overhead; estimating only
`handleOps` can falsely accept a gas limit where the outer transaction succeeds
but its inner operation fails. Wallet signing includes exactly the eight fields
in the v0.8 schema. The receipts panel preserves failed attempts, including the
initial gas-budget test on the archived series. New deployments do not stage
an issuance during setup.

## Upstream sources and licenses

- [ERC-3643 reference suite](https://github.com/ERC-3643/ERC-3643): GPL-3.0 or the
  upstream proprietary-license option; preserve upstream notices.
- [OpenZeppelin accounts](https://docs.openzeppelin.com/contracts/5.x/accounts)
- [ERC-4337 reference implementation](https://github.com/eth-infinitism/account-abstraction)

The upstream libraries do not constitute an audit of the custom market/account
integration. This implementation and its cash/credentials are a testnet PoC.
