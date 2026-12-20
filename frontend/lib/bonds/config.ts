import { isAddress, type Address } from "viem";
import manifest from "./deployment.json";
import {
  bankBondAccountAbi,
  bondCashAbi,
  bondIdentityRegistryAbi,
  bondMarketAbi,
  bondPaymasterAbi,
  bondTokenAbi,
  entryPointAbi,
} from "./abi";

const raw: Record<string, unknown> = manifest;
const keys = [
  "token",
  "cash",
  "market",
  "registry",
  "compliance",
  "bankA",
  "bankB",
  "entryPoint",
  "operator",
] as const;
export type BondAddresses = Record<(typeof keys)[number], Address>;
export const bondDeployment =
  raw.status === "deployed" &&
  raw.chainId === 11155111 &&
  keys.every(
    (key) => typeof raw[key] === "string" && isAddress(raw[key] as string),
  )
    ? {
        ...(Object.fromEntries(
          keys.map((key) => [key, raw[key]]),
        ) as BondAddresses),
        chainId: 11155111,
        paymaster:
          typeof raw.paymaster === "string" && isAddress(raw.paymaster)
            ? (raw.paymaster as Address)
            : undefined,
        relayer:
          typeof raw.relayer === "string" && isAddress(raw.relayer)
            ? (raw.relayer as Address)
            : undefined,
        sponsoredProofTx:
          typeof raw.sponsoredProofTx === "string"
            ? raw.sponsoredProofTx
            : undefined,
        deployBlock: BigInt(String(raw.deployBlock)),
        initialUserOperationTx:
          typeof raw.initialUserOperationTx === "string"
            ? raw.initialUserOperationTx
            : undefined,
      }
    : undefined;

export const bondBindings = bondDeployment
  ? ({
      token: { address: bondDeployment.token, abi: bondTokenAbi },
      cash: { address: bondDeployment.cash, abi: bondCashAbi },
      market: { address: bondDeployment.market, abi: bondMarketAbi },
      registry: {
        address: bondDeployment.registry,
        abi: bondIdentityRegistryAbi,
      },
      bankA: { address: bondDeployment.bankA, abi: bankBondAccountAbi },
      bankB: { address: bondDeployment.bankB, abi: bankBondAccountAbi },
      entryPoint: { address: bondDeployment.entryPoint, abi: entryPointAbi },
    } as const)
  : undefined;

export const bondSponsor = bondDeployment?.paymaster
  ? ({ address: bondDeployment.paymaster, abi: bondPaymasterAbi } as const)
  : undefined;
