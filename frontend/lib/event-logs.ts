type BlockRange = {
  fromBlock: bigint;
  toBlock: bigint;
};

// eth_getLogs ranges are inclusive. The configured provider permits at most
// 10,000 blocks per request. Smaller provider limits are handled below.
const MAX_BLOCKS_PER_REQUEST = 10_000n;
const MAX_CONCURRENT_REQUESTS = 4;

function isBlockRangeLimit(error: unknown): boolean {
  // Viem wraps the provider's details in several error causes. Only split for
  // an explicit range restriction; auth errors, outages and pruning must fail.
  const seen = new Set<unknown>();
  for (
    let cause = error;
    cause && typeof cause === "object" && !seen.has(cause);

  ) {
    seen.add(cause);
    const details = cause as {
      message?: unknown;
      details?: unknown;
      cause?: unknown;
    };
    for (const value of [details.details, details.message]) {
      if (typeof value !== "string") continue;
      if (
        /block range|block span|blocks? per (?:request|query)|maximum.{0,30}blocks?|blocks?.{0,80}maximum|fromblock\/toblock range/i.test(
          value,
        ) &&
        /limit|exceed|maximum|too (?:large|wide)|narrower|at most/i.test(value)
      )
        return true;
    }
    cause = details.cause;
  }
  return false;
}

export async function getEventsInChunks<T>(
  readEvents: (range: BlockRange) => Promise<T[]>,
  { fromBlock, toBlock }: BlockRange,
): Promise<T[]> {
  const events: T[] = [];

  async function readRange(range: BlockRange): Promise<T[]> {
    try {
      return await readEvents(range);
    } catch (error) {
      if (range.fromBlock === range.toBlock || !isBlockRangeLimit(error))
        throw error;
      const middle = (range.fromBlock + range.toBlock) / 2n;
      // Sequential halves keep total concurrency at four, even on retries.
      const first = await readRange({
        fromBlock: range.fromBlock,
        toBlock: middle,
      });
      const second = await readRange({
        fromBlock: middle + 1n,
        toBlock: range.toBlock,
      });
      return [...first, ...second];
    }
  }

  for (let start = fromBlock; start <= toBlock; ) {
    const requests: Promise<T[]>[] = [];
    for (let i = 0; i < MAX_CONCURRENT_REQUESTS && start <= toBlock; i++) {
      const end = start + MAX_BLOCKS_PER_REQUEST - 1n;
      const rangeEnd = end < toBlock ? end : toBlock;
      requests.push(readRange({ fromBlock: start, toBlock: rangeEnd }));
      start = rangeEnd + 1n;
    }

    // Keep concurrency bounded and merge in block order even when responses
    // arrive out of order. A failed page rejects the entire history read.
    const pages = await Promise.all(requests);
    for (const page of pages) events.push(...page);
  }

  return events;
}
