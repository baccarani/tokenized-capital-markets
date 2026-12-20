import assert from "node:assert/strict";
import { test } from "node:test";
import { createRpcForwarder } from "./rpc-upstream.ts";

const read = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "eth_getLogs",
  params: [],
});
test("retries provider throttling in JSON-RPC errors and preserves the successful response", async () => {
  let calls = 0;
  const delays: number[] = [];
  const forward = createRpcForwarder(
    async () =>
      ++calls === 1
        ? Response.json({
            error: { code: -32005, message: "rate-limit exceeded" },
          })
        : Response.json({ id: 1, result: [] }),
    {
      intervalMs: 0,
      sleep: async (ms) => {
        delays.push(ms);
      },
    },
  );
  const result = await forward(read);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [1000]);
  assert.deepEqual(JSON.parse(result.text), { id: 1, result: [] });
});
test("honors Retry-After and stops retrying persistent throttling", async () => {
  let calls = 0;
  const delays: number[] = [];
  const forward = createRpcForwarder(
    async () => {
      calls++;
      return new Response("limited", {
        status: 429,
        headers: { "Retry-After": "2" },
      });
    },
    {
      intervalMs: 0,
      retries: 2,
      sleep: async (ms) => {
        delays.push(ms);
      },
    },
  );
  assert.equal((await forward(read)).status, 429);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [2000, 2000]);
});
test("does not retry range limits, authorization failures, or submitted transactions", async () => {
  for (const [body, response] of [
    [
      read,
      Response.json({
        error: { code: -32602, message: "block range exceeds maximum" },
      }),
    ],
    [read, new Response("unauthorized", { status: 401 })],
    [
      JSON.stringify({ method: "eth_sendRawTransaction", params: ["0x"] }),
      new Response("limited", { status: 429 }),
    ],
  ] as const) {
    let calls = 0;
    const forward = createRpcForwarder(
      async () => {
        calls++;
        return response;
      },
      { intervalMs: 0 },
    );
    await forward(body);
    assert.equal(calls, 1);
  }
});
