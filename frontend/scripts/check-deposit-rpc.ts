import assert from "node:assert/strict";
import { createPublicClient, getAddress, http } from "viem";
import { sepolia } from "viem/chains";
import { depositTokenAbi, entityRegistryAbi } from "../lib/abi.ts";
import { getEventsInChunks } from "../lib/event-logs.ts";

// Exercise the same server-side proxy, contracts, and history reader as the
// dashboard. This is read-only and never prints the private upstream RPC URL.
const baseUrl = process.env.DASHBOARD_URL ?? "http://localhost:3000";
const registryAddress = getAddress(
  process.env.NEXT_PUBLIC_REGISTRY_ADDRESS ?? "",
);
const tokenAddress = getAddress(
  process.env.NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS ?? "",
);
const fromBlock = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0");
const client = createPublicClient({
  chain: sepolia,
  transport: http(new URL("/api/rpc", baseUrl).href, {
    retryCount: 0,
    timeout: 30_000,
  }),
});

try {
  assert.equal(await client.getChainId(), sepolia.id, "RPC must serve Sepolia");
  const toBlock = await client.getBlockNumber({ cacheTime: 0 });
  assert.ok(
    fromBlock <= toBlock,
    "Deployment block must not be ahead of the chain",
  );
  for (const address of [registryAddress, tokenAddress]) {
    const code = await client.getCode({ address });
    assert.ok(
      code && code !== "0x",
      "Configured contract has no deployed bytecode",
    );
  }
  const supply = await client.readContract({
    address: tokenAddress,
    abi: depositTokenAbi,
    functionName: "totalSupply",
  });
  console.log(
    "Supply read passed. Checking complete entity and activity history…",
  );
  const [entities, activity] = await Promise.all([
    getEventsInChunks(
      (range) =>
        client.getContractEvents({
          address: registryAddress,
          abi: entityRegistryAbi,
          ...range,
          strict: true,
        }),
      { fromBlock, toBlock },
    ),
    getEventsInChunks(
      (range) =>
        client.getContractEvents({
          address: tokenAddress,
          abi: depositTokenAbi,
          ...range,
          strict: true,
        }),
      { fromBlock, toBlock },
    ),
  ]);
  console.log(
    `PASS: supply ${supply}; ${entities.length} registry events; ${activity.length} token events; blocks ${fromBlock}–${toBlock}.`,
  );
} catch (error) {
  const e = error as {
    shortMessage?: string;
    message?: string;
    details?: string;
  };
  console.error(
    (e.shortMessage ?? e.message ?? "Unknown RPC error").slice(0, 500),
  );
  if (e.details) console.error(e.details.slice(0, 300));
  console.error(
    "FAIL: live deposit RPC check failed. The configured dashboard is not verified. Inspect /api/rpc and provider history availability.",
  );
  process.exitCode = 1;
}
