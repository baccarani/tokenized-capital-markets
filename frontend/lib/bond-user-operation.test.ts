import assert from "node:assert/strict";
import { test } from "node:test";
import { hashTypedData, type Address, type Hex } from "viem";
import { getUserOperationHash } from "viem/account-abstraction";
import {
  bankOperationGas,
  bankOperationTypedData,
} from "./bonds/user-operation.ts";

const entryPoint = "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" as Address;
const operation = {
  sender: "0x0000000000000000000000000000000000001234" as Address,
  nonce: 7n,
  callData: "0x1234" as Hex,
  callGasLimit: 1_000_000n,
  verificationGasLimit: 400_000n,
  preVerificationGas: 70_000n,
  maxFeePerGas: 2_000_000_000n,
  maxPriorityFeePerGas: 1_000_000_000n,
  signature: `0x${"ab".repeat(65)}` as Hex,
};

test("wallet signing payload contains exactly the ERC-4337 schema fields", () => {
  const typed = bankOperationTypedData({
    chainId: 11155111,
    entryPointAddress: entryPoint,
    userOperation: operation,
  });
  // Strict wallet encoders reject extra fields, as observed during Sepolia staging.
  assert.deepEqual(
    Object.keys(typed.message).sort(),
    typed.types.PackedUserOperation.map((field) => field.name).sort(),
  );
  assert.equal("signature" in typed.message, false);
});

test("wallet typed-data hash interoperates with the standard v0.8 user-operation hash", () => {
  const typed = bankOperationTypedData({
    chainId: 11155111,
    entryPointAddress: entryPoint,
    userOperation: operation,
  });
  assert.equal(
    hashTypedData(typed),
    getUserOperationHash({
      chainId: 11155111,
      entryPointAddress: entryPoint,
      entryPointVersion: "0.8",
      userOperation: operation,
    }),
  );
});

test("self-bundling reserves gas for execution as well as EntryPoint validation", () => {
  const budget = bankOperationGas(1_200_000n);
  assert.ok(budget.callGasLimit > 1_200_000n);
  assert.ok(
    budget.transactionGas >
      budget.callGasLimit +
        budget.verificationGasLimit +
        budget.preVerificationGas,
  );
  assert.throws(() => bankOperationGas(10_000_000n), /exceeds/);
});
