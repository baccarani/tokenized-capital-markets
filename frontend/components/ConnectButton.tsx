"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";

import { shortAddress } from "@/lib/format";
import { Badge, Button } from "./ui";

export type Role = "loading" | "treasury" | "entity" | "operator" | "none";

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function RoleBadge({ role }: { role: Role }) {
  if (role === "operator") return <Badge tone="blue">Bond operator</Badge>;
  if (role === "treasury") return <Badge tone="blue">Treasury</Badge>;
  if (role === "entity") return <Badge tone="green">Entity</Badge>;
  if (role === "none") return <Badge tone="slate">No on-chain role</Badge>;
  return <Badge tone="slate">Checking…</Badge>;
}

export function ConnectButton({ role }: { role: Role }) {
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending, variables, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const mounted = useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );

  if (!mounted) {
    return <div className="text-right" />;
  }

  if (!isConnected) {
    const pendingUid =
      isPending && variables && typeof variables.connector === "object"
        ? variables.connector.uid
        : undefined;

    const evmConnectors = connectors.filter(
      (connector) => !/phantom/i.test(connector.name),
    );

    return (
      <div className="text-right">
        {evmConnectors.length === 0 ? (
          <p className="text-xs text-slate-500">
            No browser wallet detected — install MetaMask
          </p>
        ) : (
          <div className="flex flex-col items-end gap-1.5">
            {evmConnectors.map((connector) => (
              <Button
                key={connector.uid}
                variant="ghost"
                onClick={() => connect({ connector })}
                loading={connector.uid === pendingUid}
                disabled={isPending}
              >
                <span className="flex items-center gap-2">
                  {connector.icon && (
                    <Image
                      src={connector.icon}
                      alt=""
                      width={16}
                      height={16}
                      unoptimized
                      className="h-4 w-4"
                    />
                  )}
                  Connect {connector.name}
                </span>
              </Button>
            ))}
          </div>
        )}
        {error && <p className="mt-1 text-xs text-red-600">{error.message}</p>}
      </div>
    );
  }

  if (chainId !== sepolia.id) {
    return (
      <Button onClick={() => switchChain({ chainId: sepolia.id })}>
        Switch to Sepolia
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <RoleBadge role={role} />
      <div className="text-right">
        <p className="font-mono text-sm text-slate-900">
          {shortAddress(address ?? "")}
        </p>
        <button
          onClick={() => disconnect()}
          className="text-xs text-slate-400 hover:text-slate-600"
        >
          Disconnect
        </button>
      </div>
    </div>
  );
}
