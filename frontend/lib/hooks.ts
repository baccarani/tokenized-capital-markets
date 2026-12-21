"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";

import { contractsConfigured, deployBlock, depositToken, registry } from "./contracts";
import { getEventsInChunks } from "./event-logs";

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
      // Pin the upper bound so every page belongs to the same snapshot.
      const toBlock = await client!.getBlockNumber({ cacheTime: 0 });
      const events = await getEventsInChunks(
        (range) =>
          client!.getContractEvents({ ...registry, ...range, strict: true }),
        { fromBlock: deployBlock, toBlock },
      );

      events.sort((a, b) => {
        if (a.blockNumber !== b.blockNumber) {
          return a.blockNumber > b.blockNumber ? 1 : -1;
        }
        return a.logIndex - b.logIndex;
      });

      const byAddress = new Map<string, RegisteredEntity>();
      for (const event of events) {
        switch (event.eventName) {
          case "EntityRegistered":
            byAddress.set(event.args.account.toLowerCase(), {
              address: event.args.account,
              name: event.args.name,
              entityType: Number(event.args.entityType),
            });
            break;
          case "EntityNameChanged": {
            const entity = byAddress.get(event.args.account.toLowerCase());
            if (entity) entity.name = event.args.name;
            break;
          }
          case "EntityDeregistered":
            byAddress.delete(event.args.account.toLowerCase());
            break;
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

// The reconciliation trail: every mint, transfer, rebalance, and redemption.
export function useTokenEvents() {
  const client = usePublicClient();

  return useQuery({
    queryKey: ["token-events", depositToken.address],
    enabled: contractsConfigured && Boolean(client),
    queryFn: async (): Promise<FeedEvent[]> => {
      const toBlock = await client!.getBlockNumber({ cacheTime: 0 });
      const logs = await getEventsInChunks(
        (range) =>
          client!.getContractEvents({ ...depositToken, ...range, strict: true }),
        { fromBlock: deployBlock, toBlock },
      );

      const events: FeedEvent[] = [];
      for (const log of logs) {
        switch (log.eventName) {
          case "DepositMinted":
          case "Transfer":
          case "LiquidityRebalanced":
          case "DepositRedeemed":
            events.push({
              kind: log.eventName,
              blockNumber: log.blockNumber,
              txHash: log.transactionHash,
              logIndex: log.logIndex,
              args: log.args,
            });
        }
      }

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
