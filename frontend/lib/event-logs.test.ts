import assert from "node:assert/strict";
import { test } from "node:test";

import { getEventsInChunks } from "./event-logs";

test("reads all history across page boundaries without gaps or duplicates", async () => {
  const history = [10n, 30_009n, 30_010n, 60_009n, 60_010n];
  const ranges: { fromBlock: bigint; toBlock: bigint }[] = [];
  const result = await getEventsInChunks(
    async (range) => {
      ranges.push(range);
      // Simulate the provider restriction that caused the dashboard failure.
      assert.ok(range.toBlock - range.fromBlock + 1n <= 30_000n);
      return history.filter(
        (block) => block >= range.fromBlock && block <= range.toBlock,
      );
    },
    { fromBlock: 10n, toBlock: 60_010n },
  );

  assert.deepEqual(result, history);
  assert.deepEqual(ranges, [
    { fromBlock: 10n, toBlock: 30_009n },
    { fromBlock: 30_010n, toBlock: 60_009n },
    { fromBlock: 60_010n, toBlock: 60_010n },
  ]);
});

for (const [blockCount, expectedPages] of [
  [1n, 1],
  [30_000n, 1],
  [30_001n, 2],
  [60_000n, 2],
  [1_288_551n, 43],
] as const) {
  test(`reads ${blockCount} blocks in ${expectedPages} bounded pages`, async () => {
    let pages = 0;
    let nextBlock = 11_088_689n;
    const toBlock = nextBlock + blockCount - 1n;

    await getEventsInChunks(
      async (range) => {
        assert.equal(range.fromBlock, nextBlock);
        assert.ok(range.toBlock <= toBlock);
        assert.ok(range.toBlock - range.fromBlock + 1n <= 30_000n);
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
    async ({ fromBlock }) => (fromBlock === 60_000n ? ["later event"] : []),
    { fromBlock: 0n, toBlock: 60_000n },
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
    { fromBlock: 0n, toBlock: 120_000n },
  );

  assert.equal(complete.length, 4);
  for (const finish of [...complete].reverse()) finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(complete.length, 5);
  complete[4]();

  assert.deepEqual(await result, [0n, 30_000n, 60_000n, 90_000n, 120_000n]);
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
      { fromBlock: 0n, toBlock: 30_000n },
    ),
    (error) => error === failure,
  );
});
