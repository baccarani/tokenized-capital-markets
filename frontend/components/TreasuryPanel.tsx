"use client";

import { useState } from "react";
// import { useEffect, useState } from "react";
// import { useAccount } from "wagmi";

import { depositToken, EntityType, registry } from "@/lib/contracts";
import { isAddress, parseXyzd, refToHex, shortAddress } from "@/lib/format";
import { type RegisteredEntity, useRegisteredEntities } from "@/lib/hooks";
import { type TxStatus, useTx } from "@/lib/useTx";
import { Button, Card, inputClass, Labeled } from "./ui";

function StatusLine({
  status,
  message,
}: {
  status: TxStatus;
  message: string;
}) {
  if (status === "idle" || !message) return null;
  const tone =
    status === "error"
      ? "text-red-600"
      : status === "success"
        ? "text-emerald-600"
        : "text-slate-500";
  return <p className={`mt-3 text-xs ${tone}`}>{message}</p>;
}

function EntitySelect({
  value,
  onChange,
  entities,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  entities: RegisteredEntity[];
  placeholder: string;
}) {
  return (
    <select
      className={inputClass}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{placeholder}</option>
      {entities.map((entity) => (
        <option key={entity.address} value={entity.address}>
          {entity.name} — {shortAddress(entity.address)}
        </option>
      ))}
    </select>
  );
}

function RegisterForm() {
  const tx = useTx();
  // const { address: walletAddress } = useAccount();
  const [address, setAddress] = useState("");
  // const [edited, setEdited] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState(String(EntityType.Internal));

  // Pre-fill with the connected wallet, but stop syncing once the
  // treasury user types their own address.
  // useEffect(() => {
  //   if (!edited && walletAddress) setAddress(walletAddress);
  // }, [walletAddress, edited]);

  const valid = isAddress(address) && name.trim().length > 0;

  return (
    <Card title="Register entity" subtitle="Onboard a new XYZ entity">
      <div className="space-y-3">
        <Labeled label="Entity address">
          <input
            className={inputClass}
            placeholder="0x…"
            value={address}
            onChange={(event) => {
              // setEdited(true);
              setAddress(event.target.value);
            }}
          />
        </Labeled>
        <Labeled label="Entity name">
          <input
            className={inputClass}
            placeholder="XYZ Capital Markets"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Labeled>
        <Labeled label="Entity type">
          <select
            className={inputClass}
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value={EntityType.Internal}>Internal</option>
            <option value={EntityType.Institutional}>Institutional</option>
          </select>
        </Labeled>
        <Button
          loading={tx.status === "pending"}
          disabled={!valid}
          onClick={() =>
            tx.send(
              {
                ...registry,
                functionName: "registerEntity",
                args: [address as `0x${string}`, name.trim(), Number(type)],
              },
              "Entity registration",
            )
          }
        >
          Register entity
        </Button>
        <StatusLine status={tx.status} message={tx.message} />
      </div>
    </Card>
  );
}

function MintForm({ entities }: { entities: RegisteredEntity[] }) {
  const tx = useTx();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");

  const valid = isAddress(to) && Number(amount) > 0;

  return (
    <Card title="Mint" subtitle="Tokenize an off-chain deposit">
      <div className="space-y-3">
        <Labeled label="To entity">
          <EntitySelect
            value={to}
            onChange={setTo}
            entities={entities}
            placeholder="Select an entity…"
          />
        </Labeled>
        <Labeled label="Amount (CAD)">
          <input
            className={inputClass}
            type="number"
            min="0"
            placeholder="10000.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Labeled>
        <Labeled label="Reference" hint="Links to the core-banking record">
          <input
            className={inputClass}
            placeholder="CORE-MINT-001"
            value={ref}
            onChange={(event) => setRef(event.target.value)}
          />
        </Labeled>
        <Button
          loading={tx.status === "pending"}
          disabled={!valid}
          onClick={() =>
            tx.send(
              {
                ...depositToken,
                functionName: "mint",
                args: [
                  to as `0x${string}`,
                  parseXyzd(amount),
                  refToHex(ref || "MINT"),
                ],
              },
              "Mint",
            )
          }
        >
          Mint XYZD
        </Button>
        <StatusLine status={tx.status} message={tx.message} />
      </div>
    </Card>
  );
}

function RebalanceForm({ entities }: { entities: RegisteredEntity[] }) {
  const tx = useTx();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");

  const valid =
    isAddress(from) && isAddress(to) && from !== to && Number(amount) > 0;

  return (
    <Card
      title="Rebalance"
      subtitle="Move liquidity between entities (intraday cash concentration)"
    >
      <div className="space-y-3">
        <Labeled label="From entity">
          <EntitySelect
            value={from}
            onChange={setFrom}
            entities={entities}
            placeholder="Select source…"
          />
        </Labeled>
        <Labeled label="To entity">
          <EntitySelect
            value={to}
            onChange={setTo}
            entities={entities}
            placeholder="Select destination…"
          />
        </Labeled>
        <Labeled label="Amount (CAD)">
          <input
            className={inputClass}
            type="number"
            min="0"
            placeholder="5000.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Labeled>
        <Labeled label="Reference">
          <input
            className={inputClass}
            placeholder="INTRADAY-SWEEP"
            value={ref}
            onChange={(event) => setRef(event.target.value)}
          />
        </Labeled>
        <Button
          loading={tx.status === "pending"}
          disabled={!valid}
          onClick={() =>
            tx.send(
              {
                ...depositToken,
                functionName: "rebalance",
                args: [
                  from as `0x${string}`,
                  to as `0x${string}`,
                  parseXyzd(amount),
                  refToHex(ref || "REBALANCE"),
                ],
              },
              "Rebalance",
            )
          }
        >
          Rebalance liquidity
        </Button>
        <StatusLine status={tx.status} message={tx.message} />
      </div>
    </Card>
  );
}

function BurnForm({ entities }: { entities: RegisteredEntity[] }) {
  const tx = useTx();
  const [from, setFrom] = useState("");
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");

  const valid = isAddress(from) && Number(amount) > 0;

  return (
    <Card title="Redeem (burn)" subtitle="Redeem tokens to an off-chain deposit">
      <div className="space-y-3">
        <Labeled label="From entity">
          <EntitySelect
            value={from}
            onChange={setFrom}
            entities={entities}
            placeholder="Select an entity…"
          />
        </Labeled>
        <Labeled label="Amount (CAD)">
          <input
            className={inputClass}
            type="number"
            min="0"
            placeholder="2000.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Labeled>
        <Labeled label="Reference">
          <input
            className={inputClass}
            placeholder="REDEEM-001"
            value={ref}
            onChange={(event) => setRef(event.target.value)}
          />
        </Labeled>
        <Button
          loading={tx.status === "pending"}
          disabled={!valid}
          onClick={() =>
            tx.send(
              {
                ...depositToken,
                functionName: "burn",
                args: [
                  from as `0x${string}`,
                  parseXyzd(amount),
                  refToHex(ref || "REDEEM"),
                ],
              },
              "Redemption",
            )
          }
        >
          Burn XYZD
        </Button>
        <StatusLine status={tx.status} message={tx.message} />
      </div>
    </Card>
  );
}

export function TreasuryPanel() {
  const { data: entities = [], isError } = useRegisteredEntities();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          Treasury actions
        </h2>
        <span className="text-xs text-slate-400">
          available to the TREASURY_ROLE account
        </span>
      </div>
      {isError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-600">
          The entity list failed to load, so the Mint, Rebalance, and Burn
          dropdowns are empty. Check the RPC connection and try again.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <RegisterForm />
        <MintForm entities={entities} />
        <RebalanceForm entities={entities} />
        <BurnForm entities={entities} />
      </div>
    </div>
  );
}
