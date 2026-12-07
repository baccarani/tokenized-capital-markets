"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";

import { contractsConfigured, deployBlock, depositToken, registry } from "./contracts";

export type RegisteredEntity = {
  address: `0x${string}`;
  name: string;
  entityType: number;
};

// Entities are not enumerable on-chain, so the list is rebuilt from the
// registry event log: EntityRegistered adds, EntityNameChanged renames, and
// EntityDeregistered removes. Events are applied in chain order so an address
// that is registered, deregistered, then re-registered ends up correct.
export function useRegisteredEntities() {
  const client = usePublicClient();

  return useQuery({
    queryKey: ["entities", registry.address],
    enabled: contractsConfigured && Boolean(client),
    queryFn: async (): Promise<RegisteredEntity[]> => {
      const [registeredLogs, renamedLogs, deregisteredLogs] = await Promise.all([
        client!.getContractEvents({
          address: registry.address,
          abi: registry.abi,
          eventName: "EntityRegistered",
          fromBlock: deployBlock,
          toBlock: "latest",
        }),
        client!.getContractEvents({
          address: registry.address,
          abi: registry.abi,
          eventName: "EntityNameChanged",
          fromBlock: deployBlock,
          toBlock: "latest",
        }),
        client!.getContractEvents({
          address: registry.address,
          abi: registry.abi,
          eventName: "EntityDeregistered",
          fromBlock: deployBlock,
          toBlock: "latest",
        }),
      ]);

      type RegistryLog = {
        kind: "registered" | "renamed" | "deregistered";
        blockNumber: bigint;
        logIndex: number;
        account?: `0x${string}`;
        name?: string;
        entityType?: number;
      };

      const events: RegistryLog[] = [];
      for (const log of registeredLogs) {
        events.push({
          kind: "registered",
          blockNumber: log.blockNumber ?? 0n,
          logIndex: log.logIndex ?? 0,
          account: log.args.account,
          name: log.args.name ?? "",
          entityType: Number(log.args.entityType ?? 0),
        });
      }
      for (const log of renamedLogs) {
        events.push({
          kind: "renamed",
          blockNumber: log.blockNumber ?? 0n,
          logIndex: log.logIndex ?? 0,
          account: log.args.account,
          name: log.args.name ?? undefined,
        });
      }
      for (const log of deregisteredLogs) {
        events.push({
          kind: "deregistered",
          blockNumber: log.blockNumber ?? 0n,
          logIndex: log.logIndex ?? 0,
          account: log.args.account,
        });
      }

      events.sort((a, b) => {
        if (a.blockNumber !== b.blockNumber) {
          return a.blockNumber > b.blockNumber ? 1 : -1;
        }
        return a.logIndex - b.logIndex;
      });

      const byAddress = new Map<string, RegisteredEntity>();
      for (const event of events) {
        if (!event.account) continue;
        const key = event.account.toLowerCase();
        if (event.kind === "registered") {
          byAddress.set(key, {
            address: event.account,
            name: event.name ?? "",
            entityType: event.entityType ?? 0,
          });
        } else if (event.kind === "renamed") {
          const entity = byAddress.get(key);
          if (entity && event.name !== undefined) entity.name = event.name;
        } else {
          byAddress.delete(key);
        }
      }

      return [...byAddress.values()];
    },
  });
}

export type FeedEvent = {
  kind: "DepositMinted" | "Transfer" | "LiquidityRebalanced" | "DepositRedeemed";
  blockNumber: bigint;
  txHash: `0x${string}`;
  logIndex: number;
  args: Record<string, unknown>;
};

const TOKEN_EVENTS = [
  "DepositMinted",
  "Transfer",
  "LiquidityRebalanced",
  "DepositRedeemed",
] as const;

// The reconciliation trail: every mint, transfer, rebalance, and redemption.
export function useTokenEvents() {
  const client = usePublicClient();

  return useQuery({
    queryKey: ["token-events", depositToken.address],
    enabled: contractsConfigured && Boolean(client),
    queryFn: async (): Promise<FeedEvent[]> => {
      const batches = await Promise.all(
        TOKEN_EVENTS.map((eventName) =>
          client!.getContractEvents({
            address: depositToken.address,
            abi: depositToken.abi,
            eventName,
            fromBlock: deployBlock,
            toBlock: "latest",
          }),
        ),
      );

      const events: FeedEvent[] = [];
      batches.forEach((logs, index) => {
        for (const log of logs) {
          events.push({
            kind: TOKEN_EVENTS[index],
            blockNumber: log.blockNumber ?? 0n,
            txHash: log.transactionHash ?? "0x",
            logIndex: log.logIndex ?? 0,
            args: log.args as Record<string, unknown>,
          });
        }
      });

      events.sort((a, b) => {
        if (a.blockNumber !== b.blockNumber) {
          return a.blockNumber > b.blockNumber ? -1 : 1;
        }
        return b.logIndex - a.logIndex;
      });
      return events;
    },
  });
}
