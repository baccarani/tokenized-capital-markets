type ForwarderOptions = {
  intervalMs?: number;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
};

// One shared start queue per server module protects the upstream when both
// history panels (or several tabs) scan concurrently. Never retry permanent
// errors, block-range errors, or transaction submission here.
export function createRpcForwarder(
  fetchUpstream: (body: string) => Promise<Response>,
  options: ForwarderOptions = {},
) {
  const interval = options.intervalMs ?? 400;
  const retries = options.retries ?? 3;
  const sleep =
    options.sleep ??
    ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let startQueue = Promise.resolve();
  let nextStart = 0;
  async function takeTurn() {
    const turn = startQueue.then(async () => {
      const delay = Math.max(0, nextStart - Date.now());
      if (delay) await sleep(delay);
      nextStart = Date.now() + interval;
    });
    startQueue = turn.catch(() => {});
    await turn;
  }
  return async (body: string) => {
    let readOnly = false;
    try {
      const request = JSON.parse(body);
      const items = Array.isArray(request) ? request : [request];
      readOnly =
        items.length > 0 &&
        items.every(
          (item) =>
            typeof item.method === "string" &&
            /^(eth_(?:call|getLogs|getBlockNumber|blockNumber|chainId|getBlockByNumber|getBalance|getCode|getTransactionReceipt|getTransactionByHash|estimateGas|gasPrice|maxPriorityFeePerGas|feeHistory)|net_version)$/.test(
              item.method,
            ),
        );
    } catch {
      /* Let the upstream reject malformed JSON-RPC. */
    }
    for (let attempt = 0; ; attempt++) {
      await takeTurn();
      const response = await fetchUpstream(body);
      const text = await response.text();
      let rateLimited = response.status === 429;
      try {
        const data = JSON.parse(text);
        const replies = Array.isArray(data) ? data : [data];
        rateLimited ||= replies.some((reply) =>
          /rate[- ]?limit|too many requests/i.test(reply.error?.message ?? ""),
        );
      } catch {
        /* Preserve non-JSON upstream responses. */
      }
      if (!readOnly || !rateLimited || attempt >= retries)
        return { text, status: response.status };
      const retryAfter = Number(response.headers.get("Retry-After"));
      await sleep(
        Math.min(
          5000,
          Math.max(
            1000 * 2 ** attempt,
            Number.isFinite(retryAfter) ? retryAfter * 1000 : 0,
          ),
        ),
      );
    }
  };
}
