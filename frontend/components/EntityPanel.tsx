"use client";

import { useState } from "react";
import { useAccount } from "wagmi";

import { depositToken } from "@/lib/contracts";
import { isAddress, parseXyzd, shortAddress } from "@/lib/format";
import { useRegisteredEntities } from "@/lib/hooks";
import { useTx } from "@/lib/useTx";
import { Button, Card, inputClass, Labeled } from "./ui";

export function EntityPanel() {
  const { address } = useAccount();
  const { data: entities = [] } = useRegisteredEntities();
  const tx = useTx();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");

  // An entity can pay any registered entity other than itself.
  const recipients = entities.filter(
    (entity) => entity.address.toLowerCase() !== address?.toLowerCase(),
  );
  const valid = isAddress(to) && Number(amount) > 0;

  const tone =
    tx.status === "error"
      ? "text-red-600"
      : tx.status === "success"
        ? "text-emerald-600"
        : "text-slate-500";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Entity actions</h2>
        <span className="text-xs text-slate-400">
          available to the connected XYZ entity
        </span>
      </div>
      <Card
        title="Transfer"
        subtitle="Move your tokenized deposit to another XYZ entity"
      >
        <div className="max-w-md space-y-3">
          <Labeled label="To entity">
            <select
              className={inputClass}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            >
              <option value="">Select a recipient…</option>
              {recipients.map((entity) => (
                <option key={entity.address} value={entity.address}>
                  {entity.name} — {shortAddress(entity.address)}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Amount (CAD)">
            <input
              className={inputClass}
              type="number"
              min="0"
              placeholder="1000.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Labeled>
          <Button
            loading={tx.status === "pending"}
            disabled={!valid}
            onClick={() =>
              tx.send(
                {
                  ...depositToken,
                  functionName: "transfer",
                  args: [to as `0x${string}`, parseXyzd(amount)],
                },
                "Transfer",
              )
            }
          >
            Send XYZD
          </Button>
          {tx.status !== "idle" && tx.message && (
            <p className={`text-xs ${tone}`}>{tx.message}</p>
          )}
        </div>
      </Card>
    </div>
  );
}
