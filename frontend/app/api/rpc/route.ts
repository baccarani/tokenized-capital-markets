// JSON-RPC proxy to Alchemy. Keeps the Alchemy URL (which embeds the API key)
// on the server — the browser only ever talks to /api/rpc.

import { createRpcForwarder } from "@/lib/rpc-upstream";

const ALCHEMY_RPC_URL = process.env.ALCHEMY_RPC_URL;
const forward = createRpcForwarder((body) =>
  fetch(ALCHEMY_RPC_URL ?? "", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  }),
);

export async function POST(request: Request) {
  if (!ALCHEMY_RPC_URL) {
    return Response.json(
      { error: "ALCHEMY_RPC_URL is not set in frontend/.env.local" },
      { status: 500 },
    );
  }

  const body = await request.text();

  const upstream = await forward(body);

  return new Response(upstream.text, {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}
