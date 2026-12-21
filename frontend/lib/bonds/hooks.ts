"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { getEventsInChunks } from "../event-logs";
import { bondBindings, bondDeployment, bondSponsor } from "./config";

export function useBondDashboard() {
  const client = usePublicClient();
  return useQuery({
    queryKey: [
      "bond-dashboard",
      bondDeployment?.market,
      bondDeployment?.paymaster,
    ],
    enabled: Boolean(client && bondBindings && bondDeployment),
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
    queryFn: async () => {
      if (!client || !bondBindings || !bondDeployment)
        throw new Error("Bond deployment is not configured");
      const c = bondBindings;
      const sponsorContract = bondSponsor;
      const relayer = bondDeployment.relayer;
      const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      const block = await client.getBlock({ blockNumber });
      const values = await client.multicall({
        blockNumber,
        allowFailure: false,
        contracts: [
          { ...c.token, functionName: "totalSupply" },
          {
            ...c.token,
            functionName: "balanceOf",
            args: [bondDeployment.bankA],
          },
          {
            ...c.token,
            functionName: "balanceOf",
            args: [bondDeployment.bankB],
          },
          {
            ...c.token,
            functionName: "balanceOf",
            args: [bondDeployment.market],
          },
          {
            ...c.cash,
            functionName: "balanceOf",
            args: [bondDeployment.bankA],
          },
          {
            ...c.cash,
            functionName: "balanceOf",
            args: [bondDeployment.bankB],
          },
          {
            ...c.registry,
            functionName: "isVerified",
            args: [bondDeployment.bankA],
          },
          {
            ...c.registry,
            functionName: "isVerified",
            args: [bondDeployment.bankB],
          },
          {
            ...c.registry,
            functionName: "isVerified",
            args: [bondDeployment.market],
          },
          { ...c.bankA, functionName: "signer" },
          { ...c.bankB, functionName: "signer" },
          { ...c.market, functionName: "issuedAt" },
          { ...c.market, functionName: "maturity" },
          { ...c.market, functionName: "nextCouponAt" },
          { ...c.market, functionName: "couponsPaid" },
          { ...c.market, functionName: "allocatedProceeds" },
          { ...c.market, functionName: "orderCount" },
          { ...c.market, functionName: "repoCount" },
          {
            ...c.market,
            functionName: "escrowedBonds",
            args: [bondDeployment.bankA],
          },
          {
            ...c.market,
            functionName: "escrowedBonds",
            args: [bondDeployment.bankB],
          },
          {
            ...c.entryPoint,
            functionName: "balanceOf",
            args: [bondDeployment.bankA],
          },
          {
            ...c.entryPoint,
            functionName: "balanceOf",
            args: [bondDeployment.bankB],
          },
          {
            ...c.cash,
            functionName: "allowance",
            args: [bondDeployment.bankA, bondDeployment.market],
          },
          { ...c.market, functionName: "owner" },
          { ...c.market, functionName: "FACE_VALUE" },
          { ...c.market, functionName: "COUPON_BPS" },
          { ...c.token, functionName: "paused" },
        ],
      });
      const [
        supply,
        bondsA,
        bondsB,
        escrow,
        cashA,
        cashB,
        verifiedA,
        verifiedB,
        verifiedEscrow,
        ownerA,
        ownerB,
        issuedAt,
        maturity,
        nextCouponAt,
        couponsPaid,
        allocated,
        orderCount,
        repoCount,
        escrowA,
        escrowB,
        gasA,
        gasB,
        servicingAllowance,
        issuer,
        faceValue,
        couponBps,
        paused,
      ] = values;
      // Show the latest 50 records, with the full totals clearly available.
      const orderIds = Array.from(
        { length: Math.min(Number(orderCount), 50) },
        (_, i) => orderCount - BigInt(i) - 1n,
      );
      const repoIds = Array.from(
        { length: Math.min(Number(repoCount), 50) },
        (_, i) => repoCount - BigInt(i) - 1n,
      );
      const [orders, repos, events, sponsor, operations] = await Promise.all([
        Promise.all(
          orderIds.map(async (id) => ({
            id,
            value: await client.readContract({
              ...c.market,
              functionName: "orders",
              args: [id],
              blockNumber,
            }),
          })),
        ),
        Promise.all(
          repoIds.map(async (id) => ({
            id,
            value: await client.readContract({
              ...c.market,
              functionName: "repos",
              args: [id],
              blockNumber,
            }),
          })),
        ),
        getEventsInChunks(
          (range) =>
            client.getContractEvents({ ...c.market, ...range, strict: true }),
          { fromBlock: bondDeployment.deployBlock, toBlock: blockNumber },
        ),
        sponsorContract
          ? (async () => {
              const [deposit, enabled, maxCost] = await client.multicall({
                blockNumber,
                allowFailure: false,
                contracts: [
                  { ...sponsorContract, functionName: "getDeposit" },
                  { ...sponsorContract, functionName: "sponsorshipEnabled" },
                  { ...sponsorContract, functionName: "maxCostPerOperation" },
                ],
              });
              const relayerBalance = relayer
                ? await client.getBalance({ address: relayer, blockNumber })
                : 0n;
              return { deposit, enabled, maxCost, relayerBalance };
            })()
          : Promise.resolve(undefined),
        getEventsInChunks(
          (range) =>
            client.getContractEvents({
              ...c.entryPoint,
              eventName: "UserOperationEvent",
              args: { sender: [c.bankA.address, c.bankB.address] },
              ...range,
              strict: true,
            }),
          { fromBlock: bondDeployment.deployBlock, toBlock: blockNumber },
        ),
      ]);
      const initialOrder =
        orders.find((order) => order.id === 0n)?.value ??
        (orderCount > 0n
          ? await client.readContract({
              ...c.market,
              functionName: "orders",
              args: [0n],
              blockNumber,
            })
          : undefined);
      return {
        supply,
        bondsA,
        bondsB,
        escrow,
        cashA,
        cashB,
        verifiedA,
        verifiedB,
        verifiedEscrow,
        ownerA,
        ownerB,
        issuedAt,
        maturity,
        nextCouponAt,
        couponsPaid,
        allocated,
        orderCount,
        repoCount,
        escrowA,
        escrowB,
        gasA,
        gasB,
        servicingAllowance,
        issuer,
        faceValue,
        couponBps,
        paused,
        sponsor,
        initialOrder,
        orders,
        repos,
        events: events.reverse(),
        operations: operations.reverse(),
        blockNumber,
        timestamp: block.timestamp,
      };
    },
  });
}

export function useBondRelayerStatus() {
  return useQuery({
    queryKey: ["bond-relayer", bondDeployment?.paymaster],
    queryFn: async () => {
      const response = await fetch("/api/bonds/relay", { cache: "no-store" });
      if (!response.ok) throw new Error("Platform submitter is unavailable");
      return (await response.json()) as { available: boolean };
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  });
}

export type BondDashboardData = NonNullable<
  ReturnType<typeof useBondDashboard>["data"]
>;
