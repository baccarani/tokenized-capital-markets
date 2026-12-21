import assert from "node:assert/strict";
import { test } from "node:test";

import { getEventsInChunks } from "./event-logs.ts";

test("reads all history across page boundaries without gaps or duplicates", async () => {
  const history = [10n, 10_009n, 10_010n, 20_009n, 20_010n];
  const ranges: { fromBlock: bigint; toBlock: bigint }[] = [];
  const result = await getEventsInChunks(
    async (range) => {
      ranges.push(range);
      // Simulate the provider restriction that caused the dashboard failure.
      assert.ok(range.toBlock - range.fromBlock + 1n <= 10_000n);
      return history.filter(
        (block) => block >= range.fromBlock && block <= range.toBlock,
      );
    },
    { fromBlock: 10n, toBlock: 20_010n },
  );

  assert.deepEqual(result, history);
  assert.deepEqual(ranges, [
    { fromBlock: 10n, toBlock: 10_009n },
    { fromBlock: 10_010n, toBlock: 20_009n },
    { fromBlock: 20_010n, toBlock: 20_010n },
  ]);
});

for (const [blockCount, expectedPages] of [
  [1n, 1],
  [10_000n, 1],
  [10_001n, 2],
  [20_000n, 2],
  [1_288_551n, 129],
] as const) {
  test(`reads ${blockCount} blocks in ${expectedPages} bounded pages`, async () => {
    let pages = 0;
    let nextBlock = 11_088_689n;
    const toBlock = nextBlock + blockCount - 1n;

    await getEventsInChunks(
      async (range) => {
        assert.equal(range.fromBlock, nextBlock);
        assert.ok(range.toBlock <= toBlock);
        assert.ok(range.toBlock - range.fromBlock + 1n <= 10_000n);
        nextBlock = range.toBlock + 1n;
        pages++;
        return [];
      },
      { fromBlock: nextBlock, toBlock },
    );

    assert.equal(pages, expectedPages);
    assert.equal(nextBlock, toBlock + 1n);
  });
}

test("continues past empty pages to find later events", async () => {
  const result = await getEventsInChunks(
    async ({ fromBlock }) => (fromBlock === 20_000n ? ["later event"] : []),
    { fromBlock: 0n, toBlock: 20_000n },
  );

  assert.deepEqual(result, ["later event"]);
});

test("bounds concurrent reads and preserves order when responses arrive out of order", async () => {
  const complete: (() => void)[] = [];
  const result = getEventsInChunks(
    ({ fromBlock }) =>
      new Promise<bigint[]>((resolve) => {
        complete.push(() => resolve([fromBlock]));
      }),
    { fromBlock: 0n, toBlock: 40_000n },
  );

  assert.equal(complete.length, 4);
  for (const finish of [...complete].reverse()) finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(complete.length, 5);
  complete[4]();

  assert.deepEqual(await result, [0n, 10_000n, 20_000n, 30_000n, 40_000n]);
});

test("does not request an invalid range when deployment is ahead of the chain", async () => {
  const result = await getEventsInChunks(
    async () => {
      assert.fail("must not request logs before deployment");
    },
    { fromBlock: 10n, toBlock: 9n },
  );

  assert.deepEqual(result, []);
});

test("rejects failed pages rather than returning incomplete history", async () => {
  const failure = new Error("RPC unavailable");

  await assert.rejects(
    getEventsInChunks(
      async ({ fromBlock }) => {
        if (fromBlock > 0n) throw failure;
        return ["first page event"];
      },
      { fromBlock: 0n, toBlock: 10_000n },
    ),
    (error) => error === failure,
  );
});

test("splits ranges when a provider lowers its limit, without gaps or duplicates", async () => {
  const history = [0n, 2_499n, 2_500n, 4_999n, 5_000n, 9_999n, 10_000n];
  const successfulRanges: { fromBlock: bigint; toBlock: bigint }[] = [];
  let active = 0;
  let peak = 0;
  const result = await getEventsInChunks(
    async (range) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      if (range.toBlock - range.fromBlock + 1n > 2_500n) {
        // Same provider details and nested error shape as the reported failure.
        throw new Error("Contract event query failed", {
          cause: {
            details:
              "Logs request reads too many blocks, over the maximum of 2500 per request. Use a narrower fromBlock/toBlock range.",
          },
        });
      }
      successfulRanges.push(range);
      return history.filter(
        (block) => block >= range.fromBlock && block <= range.toBlock,
      );
    },
    { fromBlock: 0n, toBlock: 50_000n },
  );

  assert.deepEqual(result, history);
  assert.ok(peak <= 4);
  successfulRanges.sort((a, b) => (a.fromBlock < b.fromBlock ? -1 : 1));
  let nextBlock = 0n;
  for (const range of successfulRanges) {
    assert.equal(range.fromBlock, nextBlock);
    nextBlock = range.toBlock + 1n;
  }
  assert.equal(nextBlock, 50_001n);
});

for (const message of [
  "RPC unavailable",
  "Unauthorized",
  "pruned history unavailable",
  "rate limit exceeded",
  "Invalid parameters: address is invalid",
]) {
  test(`does not split or hide an unrelated failure: ${message}`, async () => {
    const failure = new Error(message);
    let calls = 0;
    await assert.rejects(
      getEventsInChunks(
        async () => {
          calls++;
          throw failure;
        },
        { fromBlock: 0n, toBlock: 9_999n },
      ),
      (error) => error === failure,
    );
    assert.equal(calls, 1);
  });
}

test("stops splitting if even a single block is rejected", async () => {
  const failure = new Error("block range exceeds maximum");
  let calls = 0;
  await assert.rejects(
    getEventsInChunks(
      async () => {
        calls++;
        throw failure;
      },
      { fromBlock: 10n, toBlock: 10n },
    ),
    (error) => error === failure,
  );
  assert.equal(calls, 1);
});
