"use client";

import { useEffect, useRef, useState } from "react";
import { useReadContracts } from "wagmi";

import { depositToken, entityTypeLabel, registry } from "@/lib/contracts";
import { formatXyzd, shortAddress } from "@/lib/format";
import { type RegisteredEntity, useRegisteredEntities } from "@/lib/hooks";
import { useTx } from "@/lib/useTx";
import { Badge, Card, ConfirmDialog, KebabMenu } from "./ui";

function EntityRow({
  entity,
  balance,
  active,
  isTreasury,
}: {
  entity: RegisteredEntity;
  balance: bigint | undefined;
  active: boolean | undefined;
  isTreasury: boolean;
}) {
  const tx = useTx();
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState(entity.name);
  const committedRef = useRef(false);

  useEffect(() => {
    if (tx.status === "success") {
      setEditing(false);
      setDeleteOpen(false);
    }
    // Allow another attempt after a failed rename.
    if (tx.status === "error") committedRef.current = false;
  }, [tx.status]);

  const trimmed = name.trim();
  const pending = tx.status === "pending";
  // A deregistered entity with tokens would have its balance frozen, so block
  // delete until the balance is zero (and until the balance read resolves).
  const hasBalance = balance === undefined || balance > 0n;

  function startEdit() {
    setName(entity.name);
    committedRef.current = false;
    setEditing(true);
  }

  // Enter or blur: save when the name actually changed, otherwise just close.
  function finish() {
    if (committedRef.current || pending) return;
    committedRef.current = true;
    if (trimmed.length > 0 && trimmed !== entity.name) {
      tx.send(
        {
          ...registry,
          functionName: "setEntityName",
          args: [entity.address, trimmed],
        },
        "Rename entity",
      );
    } else {
      setEditing(false);
    }
  }

  // Escape, or blur with no change: discard and close.
  function cancel() {
    committedRef.current = true;
    setEditing(false);
  }

  function confirmDelete() {
    tx.send(
      {
        ...registry,
        functionName: "deregisterEntity",
        args: [entity.address],
      },
      "Remove entity",
    );
  }

  return (
    <tr>
      <td className="py-2.5 font-medium text-slate-900">
        {editing ? (
          <div className="space-y-1">
            <input
              className="w-48 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  finish();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  cancel();
                }
              }}
              onBlur={finish}
              disabled={pending}
              autoFocus
            />
            {pending && <p className="text-xs text-slate-400">Saving…</p>}
            {tx.status === "error" && (
              <p className="text-xs text-red-600">{tx.message}</p>
            )}
          </div>
        ) : (
          entity.name
        )}
      </td>
      <td className="py-2.5 font-mono text-xs text-slate-500">
        {shortAddress(entity.address)}
      </td>
      <td className="py-2.5 text-slate-600">
        {entityTypeLabel(entity.entityType)}
      </td>
      <td className="py-2.5">
        {active === false ? (
          <Badge tone="amber">Suspended</Badge>
        ) : (
          <Badge tone="green">Active</Badge>
        )}
      </td>
      <td className="py-2.5 text-right font-medium tabular-nums text-slate-900">
        {balance === undefined ? "—" : formatXyzd(balance)}
      </td>
      <td className="py-2.5 text-right">
        {isTreasury && (
          <KebabMenu
            label={`Actions for ${entity.name}`}
            items={[
              { label: "Edit", onClick: startEdit },
              {
                label: "Delete",
                onClick: () => setDeleteOpen(true),
                tone: "danger",
              },
            ]}
          />
        )}
        <ConfirmDialog
          open={deleteOpen}
          title="Remove entity"
          confirmLabel="Remove entity"
          loading={pending}
          confirmDisabled={hasBalance || pending}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteOpen(false)}
          message={
            <div className="space-y-2">
              {hasBalance ? (
                <p>
                  <span className="font-medium text-slate-900">
                    {entity.name}
                  </span>{" "}
                  still holds a tokenized-deposit balance. Burn or rebalance it
                  to zero before removing the entity — a deregistered entity's
                  tokens are frozen permanently.
                </p>
              ) : (
                <p>
                  Permanently remove{" "}
                  <span className="font-medium text-slate-900">
                    {entity.name}
                  </span>{" "}
                  from the registry? This deregisters it on-chain and cannot be
                  undone.
                </p>
              )}
              {tx.status === "error" && (
                <p className="text-xs text-red-600">{tx.message}</p>
              )}
            </div>
          }
        />
      </td>
    </tr>
  );
}

export function EntitiesTable({
  isTreasury = false,
}: {
  isTreasury?: boolean;
}) {
  const {
    data: entities = [],
    isLoading,
    isError,
    error,
  } = useRegisteredEntities();

  const calls = entities.flatMap((entity) => [
    {
      ...depositToken,
      functionName: "balanceOf" as const,
      args: [entity.address] as const,
    },
    {
      ...registry,
      functionName: "isActive" as const,
      args: [entity.address] as const,
    },
  ]);

  const { data: reads } = useReadContracts({
    contracts: calls,
    query: { enabled: entities.length > 0 },
  });

  return (
    <Card
      title="XYZ entities"
      subtitle="Registered internal entities and their tokenized deposit balances"
    >
      {isLoading && <p className="text-sm text-slate-400">Loading entities…</p>}

      {isError && (
        <p className="break-words text-sm text-red-600">
          Failed to load entities: {error?.message ?? "RPC error"}
        </p>
      )}

      {!isLoading && !isError && entities.length === 0 && (
        <p className="text-sm text-slate-400">
          No entities registered yet. Connect the treasury wallet and use the
          Treasury panel to register one.
        </p>
      )}

      {entities.length > 0 && (
        <div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-400">
                <th className="pb-2 font-medium">Entity</th>
                <th className="pb-2 font-medium">Address</th>
                <th className="pb-2 font-medium">Type</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 text-right font-medium">Balance</th>
                <th className="pb-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entities.map((entity, index) => (
                <EntityRow
                  key={entity.address}
                  entity={entity}
                  balance={reads?.[index * 2]?.result as bigint | undefined}
                  active={
                    reads?.[index * 2 + 1]?.result as boolean | undefined
                  }
                  isTreasury={isTreasury}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
