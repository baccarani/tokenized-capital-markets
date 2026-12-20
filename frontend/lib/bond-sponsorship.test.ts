import assert from "node:assert/strict";
import { test } from "node:test";
import { toPackedUserOperation } from "viem/account-abstraction";
import { numberToHex, pad, type Address, type Hex } from "viem";
import {
  parseSponsoredOperation,
  sponsorshipFields,
} from "./bonds/sponsorship.ts";

const a = "0x0000000000000000000000000000000000000001" as Address;
const b = "0x0000000000000000000000000000000000000002" as Address;
const pm = "0x0000000000000000000000000000000000000003" as Address;
const config = { bankA: a, bankB: b, paymaster: pm };
const packed = toPackedUserOperation({
  sender: a,
  nonce: 0n,
  callData: "0x12345678",
  callGasLimit: 500_000n,
  verificationGasLimit: 400_000n,
  preVerificationGas: 70_000n,
  maxFeePerGas: 1_000_000_000n,
  maxPriorityFeePerGas: 1n,
  ...sponsorshipFields(pm),
  signature: `0x${"ab".repeat(65)}` as Hex,
});
const json = () =>
  JSON.parse(
    JSON.stringify(packed, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  );

test("accepts only the configured bank/sponsor envelope and restores numeric fields", () => {
  assert.deepEqual(parseSponsoredOperation(json(), config), packed);
});
test("rejects malformed signatures, unknown fields, unsupported senders, and alternate paymasters", () => {
  for (const change of [
    { signature: "0x" },
    { extra: "field" },
    { sender: pm },
    { nonce: "-1" },
    {
      paymasterAndData: packed.paymasterAndData.replace(
        pm.slice(2),
        a.slice(2),
      ),
    },
    { initCode: "0x1234" },
  ]) {
    assert.throws(() =>
      parseSponsoredOperation({ ...json(), ...change }, config),
    );
  }
});
test("rejects excessive execution gas, fees, and sponsorship gas limits", () => {
  const excessiveGas = `0x${pad(numberToHex(400_000n), { size: 16 }).slice(2)}${pad(numberToHex(6_000_000n), { size: 16 }).slice(2)}`;
  const excessiveFee = `0x${pad(numberToHex(1n), { size: 16 }).slice(2)}${pad(numberToHex(51_000_000_000n), { size: 16 }).slice(2)}`;
  for (const change of [
    { accountGasLimits: excessiveGas },
    { gasFees: excessiveFee },
    {
      paymasterAndData: packed.paymasterAndData.slice(0, 42) + "ff".repeat(32),
    },
    { preVerificationGas: "100001" },
  ])
    assert.throws(() =>
      parseSponsoredOperation({ ...json(), ...change }, config),
    );
});
