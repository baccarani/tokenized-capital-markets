import { isAddress, isHex, parseEther, type Address, type Hex } from "viem";
import type { PackedUserOperation } from "viem/account-abstraction";

export const SPONSOR_VALIDATION_GAS = 200_000n;
export const SPONSOR_POST_OP_GAS = 50_000n;
export const MAX_SPONSORED_COST = parseEther("0.005");
export function sponsorshipFields(paymaster: Address) {
  return {
    paymaster,
    paymasterVerificationGasLimit: SPONSOR_VALIDATION_GAS,
    paymasterPostOpGasLimit: SPONSOR_POST_OP_GAS,
    paymasterData: "0x" as Hex,
  };
}

export function parseSponsoredOperation(
  value: unknown,
  config: { bankA: Address; bankB: Address; paymaster: Address },
): PackedUserOperation {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid operation.");
  const raw = value as Record<string, unknown>;
  const fields = [
    "sender",
    "nonce",
    "initCode",
    "callData",
    "accountGasLimits",
    "preVerificationGas",
    "gasFees",
    "paymasterAndData",
    "signature",
  ];
  if (
    Object.keys(raw).length !== fields.length ||
    !fields.every((field) => typeof raw[field] === "string")
  )
    throw new Error("Invalid operation fields.");
  const hex = (name: string, bytes?: number) => {
    const text = raw[name] as string;
    if (
      !isHex(text, { strict: true }) ||
      text.length % 2 !== 0 ||
      (bytes !== undefined && text.length !== bytes * 2 + 2)
    )
      throw new Error(`Invalid ${name}.`);
    return text;
  };
  const integer = (name: string) => {
    const text = raw[name] as string;
    if (!/^\d{1,78}$/.test(text) || BigInt(text) >= 2n ** 256n)
      throw new Error(`Invalid ${name}.`);
    return BigInt(text);
  };
  if (!isAddress(raw.sender as string))
    throw new Error("Invalid bank account.");
  const sender = raw.sender as Address;
  if (
    ![config.bankA, config.bankB].some(
      (bank) => bank.toLowerCase() === sender.toLowerCase(),
    )
  )
    throw new Error("Bank account is not sponsored.");
  const op = {
    sender,
    nonce: integer("nonce"),
    initCode: hex("initCode"),
    callData: hex("callData"),
    accountGasLimits: hex("accountGasLimits", 32),
    preVerificationGas: integer("preVerificationGas"),
    gasFees: hex("gasFees", 32),
    paymasterAndData: hex("paymasterAndData", 52),
    signature: hex("signature", 65),
  };
  if (
    op.initCode !== "0x" ||
    op.callData.length > 24_000 ||
    op.callData.length < 10
  )
    throw new Error("Unsupported bank execution.");
  if (
    op.paymasterAndData.slice(0, 42).toLowerCase() !==
    config.paymaster.toLowerCase()
  )
    throw new Error("Incorrect gas sponsor.");
  const limits = sponsoredOperationLimits(op);
  if (
    limits.sponsorValidation !== SPONSOR_VALIDATION_GAS ||
    limits.sponsorPostOp !== SPONSOR_POST_OP_GAS
  )
    throw new Error("Unsupported sponsor gas limits.");
  if (
    limits.callGas < 21_000n ||
    limits.callGas > 5_000_000n ||
    limits.verificationGas < 21_000n ||
    limits.verificationGas > 400_000n ||
    op.preVerificationGas > 100_000n
  )
    throw new Error("Operation gas budget is outside platform limits.");
  if (
    limits.maxFee === 0n ||
    limits.maxFee > 50_000_000_000n ||
    limits.priorityFee > limits.maxFee ||
    limits.maxCost > MAX_SPONSORED_COST
  )
    throw new Error("Operation exceeds the sponsorship cost limit.");
  return op;
}

export function sponsoredOperationLimits(op: PackedUserOperation) {
  const verificationGas = BigInt(op.accountGasLimits.slice(0, 34));
  const callGas = BigInt(`0x${op.accountGasLimits.slice(34)}`);
  const priorityFee = BigInt(op.gasFees.slice(0, 34));
  const maxFee = BigInt(`0x${op.gasFees.slice(34)}`);
  const sponsorValidation = BigInt(`0x${op.paymasterAndData.slice(42, 74)}`);
  const sponsorPostOp = BigInt(`0x${op.paymasterAndData.slice(74, 106)}`);
  const totalGas =
    callGas +
    verificationGas +
    op.preVerificationGas +
    sponsorValidation +
    sponsorPostOp;
  return {
    verificationGas,
    callGas,
    priorityFee,
    maxFee,
    sponsorValidation,
    sponsorPostOp,
    maxCost: totalGas * maxFee,
    transactionGas: (totalGas * 12n) / 10n + 100_000n,
  };
}
