"use client";

import { useReadContract } from "wagmi";

import { depositToken, registry } from "@/lib/contracts";
import { formatXyzd, shortAddress } from "@/lib/format";

const explorer = (address: string) =>
  `https://sepolia.etherscan.io/address/${address}`;

function Tile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

export function Overview() {
  const { data: totalSupply } = useReadContract({
    ...depositToken,
    functionName: "totalSupply",
  });

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Tile
        label="Total XYZD in issue"
        value={
          totalSupply === undefined ? "—" : formatXyzd(totalSupply as bigint)
        }
        sub="Tokenized XYZ deposits"
      />
      <Tile label="Network" value="Sepolia" sub="Ethereum test network" />
      <Tile
        label="Deposit token"
        value="XYZD"
        sub="XYZ Tokenized Deposit · 2 decimals"
      />
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          Contracts
        </p>
        <div className="mt-2 space-y-1.5 text-xs">
          <a
            href={explorer(depositToken.address)}
            target="_blank"
            rel="noreferrer"
            className="flex justify-between gap-2 text-slate-600 hover:text-blue-600"
          >
            <span>DepositToken</span>
            <span className="font-mono">
              {shortAddress(depositToken.address)}
            </span>
          </a>
          <a
            href={explorer(registry.address)}
            target="_blank"
            rel="noreferrer"
            className="flex justify-between gap-2 text-slate-600 hover:text-blue-600"
          >
            <span>EntityRegistry</span>
            <span className="font-mono">{shortAddress(registry.address)}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
