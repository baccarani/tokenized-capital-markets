"use client";

import { formatXyzd, hexToRef, shortAddress } from "@/lib/format";
import { type FeedEvent, useTokenEvents } from "@/lib/hooks";
import { Badge, Card } from "./ui";

const ZERO = "0x0000000000000000000000000000000000000000";

type Row = {
  label: string;
  tone: "blue" | "green" | "amber" | "slate";
  detail: string;
  amount: bigint;
  ref?: string;
};

function describe(event: FeedEvent): Row | null {
  const a = event.args;
  switch (event.kind) {
    case "DepositMinted":
      return {
        label: "Mint",
        tone: "green",
        detail: `Tokenized deposit to ${shortAddress(String(a.to))}`,
        amount: a.amount as bigint,
        ref: hexToRef(String(a.ref)),
      };
    case "DepositRedeemed":
      return {
        label: "Redeem",
        tone: "amber",
        detail: `Redeemed from ${shortAddress(String(a.from))}`,
        amount: a.amount as bigint,
        ref: hexToRef(String(a.ref)),
      };
    case "LiquidityRebalanced":
      return {
        label: "Rebalance",
        tone: "blue",
        detail: `${shortAddress(String(a.from))} → ${shortAddress(String(a.to))}`,
        amount: a.amount as bigint,
        ref: hexToRef(String(a.ref)),
      };
    case "Transfer":
      // Mint/burn also emit Transfer; those are shown via the events above.
      if (a.from === ZERO || a.to === ZERO) return null;
      return {
        label: "Transfer",
        tone: "slate",
        detail: `${shortAddress(String(a.from))} → ${shortAddress(String(a.to))}`,
        amount: a.value as bigint,
      };
  }
}

export function EventFeed() {
  const { data: events = [], isLoading, isError, error } = useTokenEvents();
  const rows = events
    .map((event) => ({ event, row: describe(event) }))
    .filter((entry): entry is { event: FeedEvent; row: Row } =>
      Boolean(entry.row),
    );

  return (
    <Card
      title="Reconciliation trail"
      subtitle="One shared ledger — every entry references the off-chain core-banking record"
    >
      {isLoading && <p className="text-sm text-slate-400">Loading events…</p>}

      {isError && (
        <p className="break-words text-sm text-red-600">
          Failed to load activity: {error?.message ?? "RPC error"}
        </p>
      )}

      {!isLoading && !isError && rows.length === 0 && (
        <p className="text-sm text-slate-400">No activity yet.</p>
      )}

      <ul className="space-y-2">
        {rows.slice(0, 25).map(({ event, row }) => (
          <li
            key={`${event.txHash}-${event.logIndex}`}
            className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 px-3 py-2.5"
          >
            <div className="flex items-center gap-3">
              <Badge tone={row.tone}>{row.label}</Badge>
              <div>
                <p className="text-sm text-slate-700">{row.detail}</p>
                <p className="text-xs text-slate-400">
                  Block {event.blockNumber.toString()}
                  {row.ref ? ` · ref: ${row.ref}` : ""}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium tabular-nums text-slate-900">
                {formatXyzd(row.amount)}
              </p>
              <a
                href={`https://sepolia.etherscan.io/tx/${event.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-slate-400 hover:text-blue-600"
              >
                view tx
              </a>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
