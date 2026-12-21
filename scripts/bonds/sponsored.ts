import { decodeEventLog, encodeFunctionData, type Address } from "viem";
import { toPackedUserOperation } from "viem/account-abstraction";
import {
  bankOperationGas,
  bankOperationTypedData,
} from "../../frontend/lib/bonds/user-operation.js";
import { sponsorshipFields } from "../../frontend/lib/bonds/sponsorship.js";
import {
  BATCH_MODE,
  encodeBatch,
  entryPointArtifact,
  type BatchCall,
  type BondSuite,
} from "./suite.js";

type Context = Pick<BondSuite, "client" | "operator" | "entryPoint" | "bankA">;
export async function signSponsoredOperation(
  s: Context,
  paymaster: Address,
  account: Address,
  calls: BatchCall[],
  estimatedGas?: bigint,
) {
  const callData = encodeFunctionData({
    abi: s.bankA.abi,
    functionName: "execute",
    args: [BATCH_MODE, encodeBatch(calls)],
  });
  const budget = bankOperationGas(
    estimatedGas ??
      (await s.client.estimateGas({
        account: s.entryPoint.address,
        to: account,
        data: callData,
      })),
    true,
  );
  const fees = await s.client.estimateFeesPerGas();
  const operation = {
    sender: account,
    nonce: (await s.entryPoint.read.getNonce([account, 0n])) as bigint,
    callData,
    callGasLimit: budget.callGasLimit,
    verificationGasLimit: budget.verificationGasLimit,
    preVerificationGas: budget.preVerificationGas,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    ...sponsorshipFields(paymaster),
    signature: "0x" as `0x${string}`,
  };
  operation.signature = await s.operator.signTypedData(
    bankOperationTypedData({
      chainId: await s.client.getChainId(),
      entryPointAddress: s.entryPoint.address,
      userOperation: operation,
    }),
  );
  return { operation, packed: toPackedUserOperation(operation), budget };
}

export async function sendSponsored(
  s: Context,
  paymaster: Address,
  account: Address,
  calls: BatchCall[],
  relayer = s.operator,
  estimatedGas?: bigint,
) {
  const { packed, budget } = await signSponsoredOperation(
    s,
    paymaster,
    account,
    calls,
    estimatedGas,
  );
  const hash = await relayer.writeContract({
    address: s.entryPoint.address,
    abi: entryPointArtifact.abi,
    functionName: "handleOps",
    args: [[packed], relayer.account.address],
    gas: budget.transactionGas,
  });
  const receipt = await s.client.waitForTransactionReceipt({ hash });
  const event = receipt.logs
    .map((log) => {
      try {
        return decodeEventLog({ abi: entryPointArtifact.abi, ...log });
      } catch {
        return undefined;
      }
    })
    .find((log) => log?.eventName === "UserOperationEvent");
  if (receipt.status !== "success" || !event)
    throw new Error("Sponsored bundle reverted");
  return {
    receipt,
    event: event.args as {
      sender: Address;
      paymaster: Address;
      success: boolean;
      actualGasCost: bigint;
      nonce: bigint;
    },
  };
}
