"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useSignTypedData,
  useWriteContract,
} from "wagmi";
import {
  decodeEventLog,
  encodeAbiParameters,
  encodeFunctionData,
  isHash,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { toPackedUserOperation } from "viem/account-abstraction";
import { bankBondAccountAbi, bondPaymasterAbi, entryPointAbi } from "./abi";
import { bondDeployment } from "./config";
import { bankOperationGas, bankOperationTypedData } from "./user-operation";
import { MAX_SPONSORED_COST, sponsorshipFields } from "./sponsorship";

export type BondCall = { target: Address; value: bigint; data: Hex };
export function encodeBondBatch(calls: BondCall[]) {
  return encodeAbiParameters(
    [
      {
        type: "tuple[]",
        components: [
          { name: "target", type: "address" },
          { name: "value", type: "uint256" },
          { name: "data", type: "bytes" },
        ],
      },
    ],
    [calls],
  );
}

export function useBondOperation() {
  const { address, chainId } = useAccount();
  const client = usePublicClient();
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const [state, setState] = useState<{
    status: "idle" | "pending" | "success" | "error";
    message: string;
    hash?: Hex;
  }>({ status: "idle", message: "" });

  async function send(account: Address, calls: BondCall[], label: string) {
    const d = bondDeployment;
    if (!client || !address || !d?.paymaster || chainId !== 11155111) {
      setState({
        status: "error",
        message:
          "Connect the bank operator on Sepolia. Platform sponsorship must be configured.",
      });
      return;
    }
    try {
      setState({
        status: "pending",
        message: "Checking this action and platform gas sponsorship…",
      });
      const health = await fetch("/api/bonds/relay", {
        cache: "no-store",
      }).then((response) => response.json());
      if (!health.available)
        throw new Error(
          "Platform gas sponsorship is unavailable. No transaction was submitted.",
        );
      const signer = await client.readContract({
        address: account,
        abi: bankBondAccountAbi,
        functionName: "signer",
      });
      if (signer.toLowerCase() !== address.toLowerCase())
        throw new Error(
          "The connected wallet does not operate this bank account.",
        );
      const nonce = await client.readContract({
        address: d.entryPoint,
        abi: entryPointAbi,
        functionName: "getNonce",
        args: [account, 0n],
      });
      const fees = await client.estimateFeesPerGas();
      const callData = encodeFunctionData({
        abi: bankBondAccountAbi,
        functionName: "execute",
        args: [`0x01${"00".repeat(31)}`, encodeBondBatch(calls)],
      });
      const budget = bankOperationGas(
        await client.estimateGas({
          account: d.entryPoint,
          to: account,
          data: callData,
        }),
        true,
      );
      const operation = {
        sender: account,
        nonce,
        callData,
        callGasLimit: budget.callGasLimit,
        verificationGasLimit: budget.verificationGasLimit,
        preVerificationGas: budget.preVerificationGas,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
        ...sponsorshipFields(d.paymaster),
        signature: "0x" as Hex,
      };
      const cost =
        (budget.callGasLimit +
          budget.verificationGasLimit +
          budget.preVerificationGas +
          operation.paymasterVerificationGasLimit +
          operation.paymasterPostOpGasLimit) *
        fees.maxFeePerGas;
      const deposit = await client.readContract({
        address: d.paymaster,
        abi: bondPaymasterAbi,
        functionName: "getDeposit",
      });
      if (cost > MAX_SPONSORED_COST)
        throw new Error(
          "Network fees exceed the platform sponsorship limit. Try again later.",
        );
      if (deposit < cost)
        throw new Error(
          "The platform gas sponsor needs a top-up. Your wallet will not be charged.",
        );
      setState({
        status: "pending",
        message: `Sign “${label}” once. The bank platform pays the network fees.`,
      });
      operation.signature = await signTypedDataAsync(
        bankOperationTypedData({
          chainId: 11155111,
          entryPointAddress: d.entryPoint,
          userOperation: operation,
        }),
      );
      const packed = toPackedUserOperation(operation);
      setState({
        status: "pending",
        message:
          "The platform is submitting your signed action. Waiting for confirmation…",
      });
      const response = await fetch("/api/bonds/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: packed }, (_key, value) =>
          typeof value === "bigint" ? value.toString() : value,
        ),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error ?? "The platform could not submit this action.",
        );
      if (!isHash(result.hash))
        throw new Error("The platform returned an invalid receipt.");
      const hash = result.hash as Hex;
      const receipt = await client.getTransactionReceipt({ hash });
      const event = receipt.logs
        .filter(
          (log) => log.address.toLowerCase() === d.entryPoint.toLowerCase(),
        )
        .map((log) => {
          try {
            return decodeEventLog({
              abi: entryPointAbi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return undefined;
          }
        })
        .find(
          (log) =>
            log?.eventName === "UserOperationEvent" &&
            log.args.sender.toLowerCase() === account.toLowerCase() &&
            log.args.nonce === nonce,
        );
      if (
        receipt.status !== "success" ||
        !event ||
        event.eventName !== "UserOperationEvent" ||
        !event.args.success ||
        event.args.paymaster.toLowerCase() !== d.paymaster.toLowerCase()
      )
        throw new Error(
          `Action did not complete. Inspect transaction ${hash}.`,
        );
      setState({
        status: "success",
        message: `${label} confirmed. Gas was paid by the platform paymaster.`,
        hash,
      });
    } catch (error) {
      const e = error as { shortMessage?: string; message?: string };
      setState({
        status: "error",
        message: e.shortMessage ?? e.message ?? "Bank action failed.",
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["bond-dashboard"] });
    }
  }

  async function fundSponsor() {
    const d = bondDeployment;
    if (!client || !address || !d?.paymaster || chainId !== 11155111) return;
    try {
      setState({
        status: "pending",
        message:
          "Confirm the sponsor top-up. This maintenance transaction uses your operator wallet gas.",
      });
      const hash = await writeContractAsync({
        address: d.entryPoint,
        abi: entryPointAbi,
        functionName: "depositTo",
        args: [d.paymaster],
        value: parseEther("0.01"),
      });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new Error("Sponsor top-up reverted.");
      setState({
        status: "success",
        message: "Platform gas sponsor topped up.",
        hash,
      });
      await queryClient.invalidateQueries({ queryKey: ["bond-dashboard"] });
    } catch (error) {
      const e = error as { shortMessage?: string; message?: string };
      setState({
        status: "error",
        message: e.shortMessage ?? e.message ?? "Sponsor top-up failed.",
      });
    }
  }
  return { ...state, pending: state.status === "pending", send, fundSponsor };
}
