import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createPublicClient,
  decodeEventLog,
  getAddress,
  http,
  type Hex,
} from "viem";
import { sepolia } from "viem/chains";
import {
  bankBondAccountAbi,
  bondCashAbi,
  bondIdentityRegistryAbi,
  bondMarketAbi,
  bondPaymasterAbi,
  bondTokenAbi,
  entryPointAbi,
} from "../lib/bonds/abi.ts";
import { getEventsInChunks } from "../lib/event-logs.ts";

const d = JSON.parse(
  readFileSync(
    new URL("../lib/bonds/deployment.json", import.meta.url),
    "utf8",
  ),
) as Record<string, string>;
const client = createPublicClient({
  chain: sepolia,
  transport: http(
    new URL("/api/rpc", process.env.DASHBOARD_URL ?? "http://localhost:3000")
      .href,
    { retryCount: 0, timeout: 30_000 },
  ),
});
const address = (key: string) => getAddress(d[key]);
try {
  assert.equal(d.status, "deployed", "Bond deployment is incomplete");
  assert.equal(await client.getChainId(), 11155111, "RPC must serve Sepolia");
  for (const key of [
    "token",
    "cash",
    "market",
    "registry",
    "compliance",
    "bankA",
    "bankB",
    "entryPoint",
  ]) {
    const code = await client.getCode({ address: address(key) });
    assert.ok(code && code !== "0x", `${key} has no deployed bytecode`);
  }
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const readToken = {
    address: address("token"),
    abi: bondTokenAbi,
    blockNumber,
  };
  const supply = await client.readContract({
    ...readToken,
    functionName: "totalSupply",
  });
  const balances = await Promise.all(
    ["bankA", "bankB", "market"].map((key) =>
      client.readContract({
        ...readToken,
        functionName: "balanceOf",
        args: [address(key)],
      }),
    ),
  );
  assert.equal(
    balances.reduce((sum, value) => sum + value, 0n),
    supply,
    "Bond positions do not reconcile",
  );
  for (const key of ["bankA", "bankB", "market"])
    assert.equal(
      await client.readContract({
        address: address("registry"),
        abi: bondIdentityRegistryAbi,
        functionName: "isVerified",
        args: [address(key)],
        blockNumber,
      }),
      true,
      `${key} identity is not verified`,
    );
  for (const key of ["bankA", "bankB"]) {
    assert.equal(
      getAddress(
        await client.readContract({
          address: address(key),
          abi: bankBondAccountAbi,
          functionName: "entryPoint",
          blockNumber,
        }),
      ),
      address("entryPoint"),
    );
    assert.equal(
      getAddress(
        await client.readContract({
          address: address(key),
          abi: bankBondAccountAbi,
          functionName: "signer",
          blockNumber,
        }),
      ),
      address("operator"),
    );
    await client.readContract({
      address: address("cash"),
      abi: bondCashAbi,
      functionName: "balanceOf",
      args: [address(key)],
      blockNumber,
    });
  }
  assert.ok(d.initialUserOperationTx, "Initial ERC-4337 staging is incomplete");
  const receipt = await client.getTransactionReceipt({
    hash: d.initialUserOperationTx as Hex,
  });
  assert.equal(receipt.status, "success");
  const operation = receipt.logs
    .map((log) => {
      try {
        return decodeEventLog({
          abi: entryPointAbi,
          data: log.data,
          topics: log.topics,
        });
      } catch {
        return undefined;
      }
    })
    .find((event) => event?.eventName === "UserOperationEvent");
  assert.ok(
    operation?.eventName === "UserOperationEvent" && operation.args.success,
    "No successful ERC-4337 receipt",
  );
  assert.ok(d.paymaster && d.relayer && d.sponsoredProofTx, "Paymaster/relayer verification is incomplete");
  const deposit = await client.readContract({ address: address("paymaster"), abi: bondPaymasterAbi, functionName: "getDeposit", blockNumber });
  assert.ok(deposit > 0n, "Platform sponsor has no gas deposit");
  assert.equal(await client.readContract({ address: address("paymaster"), abi: bondPaymasterAbi, functionName: "sponsorshipEnabled", blockNumber }), true);
  assert.ok(await client.getBalance({ address: address("relayer"), blockNumber }) > 0n, "Platform relayer is unfunded");
  assert.equal((await fetch(new URL("/api/bonds/relay", process.env.DASHBOARD_URL ?? "http://localhost:3000")).then((r) => r.json())).available, true, "Platform relayer is not configured");
  const sponsorReceipt = await client.getTransactionReceipt({ hash: d.sponsoredProofTx as Hex });
  const sponsored = sponsorReceipt.logs.filter((log) => log.address.toLowerCase() === d.entryPoint.toLowerCase()).map((log) => { try { return decodeEventLog({ abi: entryPointAbi, data: log.data, topics: log.topics }); } catch { return undefined; } }).find((event) => event?.eventName === "UserOperationEvent");
  assert.ok(sponsored?.eventName === "UserOperationEvent" && sponsored.args.success);
  if (sponsored?.eventName === "UserOperationEvent") {
    assert.equal(getAddress(sponsored.args.paymaster), address("paymaster"));
    assert.equal(sponsored.args.actualGasCost.toString(), d.sponsoredProofCost);
  }
  const submitted = await client.getTransaction({ hash: d.sponsoredProofTx as Hex });
  assert.equal(getAddress(submitted.from), address("relayer"));
  const events = await getEventsInChunks(
    (range) =>
      client.getContractEvents({
        address: address("market"),
        abi: bondMarketAbi,
        ...range,
        strict: true,
      }),
    { fromBlock: BigInt(d.deployBlock), toBlock: blockNumber },
  );
  assert.ok(
    events.some((event) => event.eventName === "BondsIssued"),
    "Issuance event is missing",
  );
  assert.ok(
    events.some((event) => event.eventName === "OrderOpened"),
    "Primary escrow order is missing",
  );
  console.log(
    `PASS: ${supply} bonds reconcile; all three identities verified; funded paymaster/relayer; actual sponsored ERC-4337 receipt confirmed; ${events.length} market events.`,
  );
} catch (error) {
  const e = error as { shortMessage?: string; message?: string };
  console.error(
    "FAIL: bond deployment not verified:",
    (e.shortMessage ?? e.message ?? "Unknown error").slice(0, 400),
  );
  process.exitCode = 1;
}
