import assert from "node:assert/strict";
import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { network } from "hardhat";
import { decodeEventLog, getAddress, getContract, type Hex } from "viem";
import { signSponsoredOperation } from "./bonds/sponsored.js";
import { contractCall, entryPointArtifact, trex } from "./bonds/suite.js";

const manifest = new URL(
  "../frontend/lib/bonds/deployment.json",
  import.meta.url,
);
const record = new URL("../deployments/bonds-sepolia.json", import.meta.url);
const d = JSON.parse(readFileSync(manifest, "utf8"));
const { viem } = await network.create();
const client = await viem.getPublicClient();
if ((await client.getChainId()) !== 11155111) throw new Error("Sepolia only");
chmodSync(new URL("../frontend/.env.local", import.meta.url), 0o600);
const [operator] = await viem.getWalletClients();
const bankA = await viem.getContractAt("BankBondAccount", d.bankA);
const cash = await viem.getContractAt("BondSettlementCash", d.cash);
const paymaster = await viem.getContractAt("BondPaymaster", d.paymaster);
const entryPoint = getContract({
  address: d.entryPoint,
  abi: entryPointArtifact.abi,
  client: { public: client, wallet: operator },
});
const existing = d.sponsoredProofTx as Hex | undefined;
if (existing) {
  console.log(`Sponsorship already verified: ${existing}`);
  process.exit(0);
}
assert.equal(
  (await fetch("http://localhost:3000/api/bonds/relay").then((r) => r.json()))
    .available,
  true,
);
const malformed = await fetch("http://localhost:3000/api/bonds/relay", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ operation: { sender: d.bankA } }),
});
assert.equal(malformed.status, 400, "Malformed operation must be rejected");
const bankDeposit = await entryPoint.read.balanceOf([d.bankA]);
const signerBalance = await client.getBalance({
  address: operator.account.address,
});
const sponsorBalance = await paymaster.read.getDeposit();
if (d.issuanceMode === "manual") {
  const market = await viem.getContractAt("BondMarket", d.market);
  if (await market.read.issuedAt() === 0n) {
    const token = getContract({ address: d.token, abi: trex.Token.abi, client: { public: client, wallet: operator } });
    const { packed: issuance } = await signSponsoredOperation(
      { client, operator, entryPoint, bankA }, d.paymaster, d.bankA,
      [
        contractCall(market, "issue", []),
        contractCall(token, "approve", [d.market, 10_000n]),
        contractCall(market, "openOrder", [d.bankB, 10_000n, 100_000n, (await client.getBlock()).timestamp + 30n * 86400n]),
      ],
    );
    await client.simulateContract({
      address: entryPoint.address, abi: entryPoint.abi, functionName: "handleOps",
      args: [[issuance], d.relayer], account: d.relayer,
      gas: 5_000_000n,
    });
    assert.equal(await market.read.issuedAt(), 0n);
    assert.equal(await token.read.totalSupply(), 0n);
    console.log("PASS: full sponsored issuance batch simulates on Sepolia; actual issuance remains for the user.");
  }
}
// A zero approval verifies sponsorship without buying/selling, moving assets,
// issuing any bonds, or changing an existing primary offer.
const { packed } = await signSponsoredOperation(
  { client, operator, entryPoint, bankA },
  d.paymaster,
  d.bankA,
  [contractCall(cash, "approve", [d.market, 0n])],
);
const body = JSON.stringify({ operation: packed }, (_key, value) =>
  typeof value === "bigint" ? value.toString() : value,
);
const response = await fetch("http://localhost:3000/api/bonds/relay", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body,
});
const result = await response.json();
if (!response.ok) throw new Error(`Sponsored relay failed: ${result.error}`);
const receipt = await client.getTransactionReceipt({ hash: result.hash });
const transaction = await client.getTransaction({ hash: result.hash });
assert.equal(
  getAddress(transaction.from),
  getAddress(d.relayer),
  "Server relayer must submit the transaction",
);
const event = receipt.logs
  .map((log) => {
    try {
      return decodeEventLog({ abi: entryPointArtifact.abi, ...log });
    } catch {
      return undefined;
    }
  })
  .find((item) => item?.eventName === "UserOperationEvent");
assert.ok(event);
const args = event.args as {
  success: boolean;
  paymaster: string;
  actualGasCost: bigint;
};
assert.equal(args.success, true);
assert.equal(getAddress(args.paymaster), getAddress(d.paymaster));
assert.equal(
  await entryPoint.read.balanceOf([d.bankA]),
  bankDeposit,
  "Bank prefund must be unchanged",
);
assert.equal(
  await client.getBalance({ address: operator.account.address }),
  signerBalance,
  "Signing wallet must not pay ETH",
);
assert.equal(
  sponsorBalance - (await paymaster.read.getDeposit()),
  args.actualGasCost,
  "Sponsor deposit must pay the exact recorded operation cost",
);
const retry = await fetch("http://localhost:3000/api/bonds/relay", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body,
});
assert.equal(retry.status, 200);
assert.equal(
  (await retry.json()).hash,
  result.hash,
  "A repeated request must reuse the receipt",
);
d.sponsoredProofTx = result.hash;
d.sponsoredProofCost = args.actualGasCost.toString();
const json = `${JSON.stringify(d, null, 2)}\n`;
writeFileSync(manifest, json);
writeFileSync(record, json);
console.log(
  `PASS: platform relay + paymaster executed ${result.hash}; bank prefund and signing-wallet ETH unchanged; sponsor paid ${args.actualGasCost} wei.`,
);
