type BlockRange = {
  fromBlock: bigint;
  toBlock: bigint;
};

// eth_getLogs ranges are inclusive. Bound historical reads to 30,000 blocks
// per request so they continue to work as the chain grows.
const MAX_BLOCKS_PER_REQUEST = 30_000n;
const MAX_CONCURRENT_REQUESTS = 4;

export async function getEventsInChunks<T>(
  readEvents: (range: BlockRange) => Promise<T[]>,
  { fromBlock, toBlock }: BlockRange,
): Promise<T[]> {
  const events: T[] = [];

  for (let start = fromBlock; start <= toBlock; ) {
    const requests: Promise<T[]>[] = [];
    for (let i = 0; i < MAX_CONCURRENT_REQUESTS && start <= toBlock; i++) {
      const end = start + MAX_BLOCKS_PER_REQUEST - 1n;
      const rangeEnd = end < toBlock ? end : toBlock;
      requests.push(readEvents({ fromBlock: start, toBlock: rangeEnd }));
      start = rangeEnd + 1n;
    }

    // Keep concurrency bounded and merge in block order even when responses
    // arrive out of order. A failed page rejects the entire history read.
    const pages = await Promise.all(requests);
    for (const page of pages) events.push(...page);
  }

  return events;
}
