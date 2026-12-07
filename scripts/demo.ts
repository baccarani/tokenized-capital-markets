// Phase 1 PoC walkthrough: XYZ internal-treasury tokenized deposits.
//
// Runs an end-to-end scenario on a fresh in-memory chain and narrates how the
// deposit token proves the infrastructure, improves liquidity movement, and
// reduces operational friction. Run with: npx hardhat run scripts/demo.ts

import { network } from "hardhat";
import { stringToHex } from "viem";

const EntityType = { Internal: 0, Institutional: 1 } as const;

const ref = (label: string) => stringToHex(label, { size: 32 });
// XYZD has 2 decimals (CAD cents).
const cad = (dollars: number): bigint => BigInt(Math.round(dollars * 100));
const fmt = (cents: bigint): string =>
  `$${(Number(cents) / 100).toLocaleString("en-CA", { minimumFractionDigits: 2 })}`;

const line = () => console.log("─".repeat(72));

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [admin, treasury, capitalMarkets, wealth, usOps, treasuryDesk] =
  await viem.getWalletClients();

line();
console.log("XYZ TOKENIZED DEPOSITS — PHASE 1: INTERNAL TREASURY POC");
line();

// ── Setup: deploy the permissioned ledger ────────────────────────────────────
const registry = await viem.deployContract("EntityRegistry");
const token = await viem.deployContract("DepositToken", [registry.address]);
const deployBlock = await publicClient.getBlockNumber();

const treasuryRole = await registry.read.TREASURY_ROLE();
await registry.write.grantRole([treasuryRole, treasury.account.address]);

const registryT = await viem.getContractAt("EntityRegistry", registry.address, {
  client: { wallet: treasury },
});
const tokenT = await viem.getContractAt("DepositToken", token.address, {
  client: { wallet: treasury },
});

console.log(`Deployed EntityRegistry  ${registry.address}`);
console.log(`Deployed DepositToken    ${token.address}  (${await token.read.symbol()}, ${await token.read.decimals()} decimals)`);
console.log("XYZ Treasury granted TREASURY_ROLE.\n");

// ── Onboard XYZ internal entities ────────────────────────────────────────────
const entities = [
  { name: "XYZ Capital Markets", wallet: capitalMarkets },
  { name: "XYZ Wealth Management", wallet: wealth },
  { name: "XYZ US Operations", wallet: usOps },
  { name: "XYZ Treasury Desk", wallet: treasuryDesk },
];
for (const e of entities) {
  await registryT.write.registerEntity([
    e.wallet.account.address,
    e.name,
    EntityType.Internal,
  ]);
}
console.log(`Registered ${entities.length} XYZ internal entities on the permissioned ledger.\n`);

// ── Tokenize off-chain deposits (mint) ───────────────────────────────────────
console.log("STEP 1 — Tokenize existing core-banking deposits");
const openingDeposits: Array<[(typeof entities)[number], number]> = [
  [entities[0], 5_000_000],
  [entities[1], 2_000_000],
  [entities[2], 3_000_000],
];
for (const [e, amount] of openingDeposits) {
  await tokenT.write.mint([e.wallet.account.address, cad(amount), ref(`MINT-${e.name}`)]);
  console.log(`  minted ${fmt(cad(amount))} XYZD to ${e.name}`);
}
console.log(`  total XYZD in issue: ${fmt(await token.read.totalSupply())}\n`);

// ── Intra-group payment: instant settlement ──────────────────────────────────
console.log("STEP 2 — Intra-group payment (near-instant settlement)");
const tokenCapMkts = await viem.getContractAt("DepositToken", token.address, {
  client: { wallet: capitalMarkets },
});
const payHash = await tokenCapMkts.write.transfer([
  wealth.account.address,
  cad(750_000),
]);
await publicClient.waitForTransactionReceipt({ hash: payHash });
console.log(`  XYZ Capital Markets paid XYZ Wealth Management ${fmt(cad(750_000))}`);
console.log("  final on-chain in a single transaction — no batch window.\n");

// ── Treasury rebalancing: intraday liquidity concentration ───────────────────
console.log("STEP 3 — Treasury liquidity rebalancing (cash concentration)");
await tokenT.write.rebalance([
  usOps.account.address,
  treasuryDesk.account.address,
  cad(1_200_000),
  ref("INTRADAY-SWEEP"),
]);
console.log(`  Treasury swept ${fmt(cad(1_200_000))} of idle liquidity`);
console.log("  from XYZ US Operations to XYZ Treasury Desk.\n");

// ── Redemption (burn) ────────────────────────────────────────────────────────
console.log("STEP 4 — Redeem tokens back to an off-chain deposit");
await tokenT.write.burn([wealth.account.address, cad(500_000), ref("REDEEM-1")]);
console.log(`  burned ${fmt(cad(500_000))} XYZD held by XYZ Wealth Management.\n`);

// ── Closing positions ────────────────────────────────────────────────────────
line();
console.log("CLOSING POSITIONS");
line();
for (const e of entities) {
  const bal = await token.read.balanceOf([e.wallet.account.address]);
  console.log(`  ${e.name.padEnd(26)} ${fmt(bal)}`);
}
console.log(`  ${"TOTAL XYZD IN ISSUE".padEnd(26)} ${fmt(await token.read.totalSupply())}\n`);

// ── Reconciliation trail ─────────────────────────────────────────────────────
line();
console.log("RECONCILIATION TRAIL (one shared ledger, every entry references core banking)");
line();
for (const eventName of [
  "DepositMinted",
  "Transfer",
  "LiquidityRebalanced",
  "DepositRedeemed",
] as const) {
  const events = await publicClient.getContractEvents({
    address: token.address,
    abi: token.abi,
    eventName,
    fromBlock: deployBlock,
    strict: true,
  });
  for (const ev of events) {
    console.log(`  ${eventName.padEnd(20)} ${JSON.stringify(ev.args, (_k, v) =>
      typeof v === "bigint" ? fmt(v) : v,
    )}`);
  }
}

line();
console.log("WHAT THIS PHASE 1 POC PROVES");
line();
console.log("  Infrastructure   permissioned deposit token works end-to-end:");
console.log("                   register → mint → transfer → rebalance → burn.");
console.log("  Liquidity        entities move funds in one transaction, any time;");
console.log("                   Treasury concentrates idle cash intraday on demand.");
console.log("  Less friction    a single shared ledger replaces manual intercompany");
console.log("                   transfers; every entry carries a core-banking ref.");
line();
