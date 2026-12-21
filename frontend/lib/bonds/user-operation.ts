import { getUserOperationTypedData } from "viem/account-abstraction";

export function bankOperationGas(
  estimatedExecutionGas: bigint,
  sponsored = false,
) {
  const callGasLimit = (estimatedExecutionGas * 13n) / 10n;
  if (callGasLimit > 5_000_000n)
    throw new Error("Bank operation exceeds the PoC execution gas budget.");
  const verificationGasLimit = 400_000n;
  const preVerificationGas = 70_000n;
  // handleOps may return successfully even when an inner call fails. Estimating
  // only handleOps can therefore select a gas limit that starves execution.
  const transactionGas =
    ((callGasLimit +
      verificationGasLimit +
      preVerificationGas +
      (sponsored ? 250_000n : 0n)) *
      12n) /
      10n +
    100_000n;
  return {
    callGasLimit,
    verificationGasLimit,
    preVerificationGas,
    transactionGas,
  };
}

// Some viem versions return a packed message containing `signature`, although
// that field is deliberately absent from the ERC-4337 signing schema. Strict
// wallet encoders reject extra fields. Sign exactly the specified eight fields.
export function bankOperationTypedData(
  parameters: Parameters<typeof getUserOperationTypedData>[0],
) {
  const typed = getUserOperationTypedData(parameters);
  const message = typed.message;
  return {
    ...typed,
    message: {
      sender: message.sender,
      nonce: message.nonce,
      initCode: message.initCode,
      callData: message.callData,
      accountGasLimits: message.accountGasLimits,
      preVerificationGas: message.preVerificationGas,
      gasFees: message.gasFees,
      paymasterAndData: message.paymasterAndData,
    },
  };
}
