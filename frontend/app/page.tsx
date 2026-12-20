"use client";

import { useAccount, useReadContracts } from "wagmi";
import { sepolia } from "wagmi/chains";

import { ConnectButton, type Role } from "@/components/ConnectButton";
import { EntitiesTable } from "@/components/EntitiesTable";
import { EntityPanel } from "@/components/EntityPanel";
import { EventFeed } from "@/components/EventFeed";
import { Overview } from "@/components/Overview";
import { TreasuryPanel } from "@/components/TreasuryPanel";
import { contractsConfigured, registry } from "@/lib/contracts";

const ZERO = "0x0000000000000000000000000000000000000000" as const;

function NotConfigured() {
  return (
    <div className="mx-auto mt-16 max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6">
      <h2 className="text-sm font-semibold text-amber-800">
        Contracts not configured
      </h2>
      <p className="mt-2 text-sm text-amber-700">
        Deploy the contracts to Sepolia, then set{" "}
        <code className="font-mono">NEXT_PUBLIC_REGISTRY_ADDRESS</code> and{" "}
        <code className="font-mono">NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS</code> in{" "}
        <code className="font-mono">frontend/.env.local</code> (see{" "}
        <code className="font-mono">.env.example</code>) and restart the dev
        server.
      </p>
    </div>
  );
}

export default function Home() {
  const { address, isConnected, chainId } = useAccount();
  const onSepolia = chainId === sepolia.id;

  const { data: roleReads } = useReadContracts({
    contracts: [
      {
        ...registry,
        functionName: "isTreasury",
        args: [address ?? ZERO],
      },
      {
        ...registry,
        functionName: "isActive",
        args: [address ?? ZERO],
      },
    ],
    query: { enabled: contractsConfigured && Boolean(address) },
  });

  const isTreasury = roleReads?.[0]?.result === true;
  const isEntity = roleReads?.[1]?.result === true;
  const role: Role = !isConnected
    ? "none"
    : !roleReads
      ? "loading"
      : isTreasury
        ? "treasury"
        : isEntity
          ? "entity"
          : "none";

  const showPanels = isConnected && onSepolia && contractsConfigured;

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              XYZ Tokenized Deposits
            </h1>
            <p className="text-xs text-slate-500">
              Phase 1 · Internal Treasury proof of concept
            </p>
          </div>
          {contractsConfigured && <ConnectButton role={role} />}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {!contractsConfigured ? (
          <NotConfigured />
        ) : (
          <>
            <Overview />

            <div className="grid gap-6 lg:grid-cols-2">
              <EntitiesTable isTreasury={isTreasury} />
              <EventFeed />
            </div>

            {showPanels && isTreasury && <TreasuryPanel />}
            {showPanels && isEntity && <EntityPanel />}

            {isConnected && onSepolia && role === "none" && (
              <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                This account has no on-chain role. Connect the deploying wallet
                for treasury actions, or have the treasury register this
                account as an entity.
              </p>
            )}

            {!isConnected && (
              <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                Connect MetaMask to register entities, mint, rebalance, or
                transfer. The dashboard above is read-only until you connect.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
