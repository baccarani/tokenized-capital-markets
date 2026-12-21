"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";

export type TxStatus = "idle" | "pending" | "success" | "error";

// Wraps a contract write: prompts the wallet, waits for the receipt, then
// refreshes the dashboard's read queries.
export function useTx() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const queryClient = useQueryClient();
  const { address } = useAccount();
  const [status, setStatus] = useState<TxStatus>("idle");
  const [message, setMessage] = useState("");

  async function send(
    params: Parameters<typeof writeContractAsync>[0],
    label: string,
    onConfirmed?: () => void,
  ) {
    try {
      setStatus("pending");
      setMessage("Confirm the transaction in your wallet…");
      // Estimate gas through our RPC proxy before sending. This surfaces real
      // on-chain revert reasons (decoded custom errors) early and provides a
      // bounded gas value so MetaMask never sends with an uncapped gas limit.
      const estimate = await publicClient!.estimateContractGas({
        ...params,
        account: address,
      });
      const gas = (estimate * 12n) / 10n;
      const hash = await writeContractAsync({ ...params, gas });
      setMessage("Submitted — waiting for confirmation…");
      const receipt = await publicClient!.waitForTransactionReceipt({ hash });
      if (receipt.status === "reverted") {
        setStatus("error");
        setMessage(`${label} reverted on-chain.`);
        return;
      }
      setStatus("success");
      setMessage(`${label} confirmed.`);
      onConfirmed?.();
      await queryClient.invalidateQueries();
    } catch (err) {
      setStatus("error");
      const e = err as { shortMessage?: string; message?: string };
      setMessage(e.shortMessage ?? e.message ?? "Transaction failed.");
    }
  }

  return { status, message, send };
}
