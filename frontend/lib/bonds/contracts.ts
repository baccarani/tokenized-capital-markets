import type { Address } from "viem";
import {
  bondAccountAbi,
  bondComplianceAbi,
  bondIdentityRegistryAbi,
  bondTokenAbi,
} from "./abi";

// Explicit deployment bindings, independent of deposit addresses. The active
// Sepolia manifest and bank-specific bindings are exported from ./config.
export type BondDeployment = {
  chainId: number;
  token: Address;
  identityRegistry: Address;
  compliance: Address;
};

export function getBondContracts(deployment: BondDeployment) {
  return {
    token: {
      address: deployment.token,
      abi: bondTokenAbi,
      chainId: deployment.chainId,
    },
    identityRegistry: {
      address: deployment.identityRegistry,
      abi: bondIdentityRegistryAbi,
      chainId: deployment.chainId,
    },
    compliance: {
      address: deployment.compliance,
      abi: bondComplianceAbi,
      chainId: deployment.chainId,
    },
  } as const;
}

export function getBondAccount(address: Address, chainId: number) {
  return { address, abi: bondAccountAbi, chainId } as const;
}
