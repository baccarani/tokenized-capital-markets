import { sepolia } from "wagmi/chains";

import { depositTokenAbi, entityRegistryAbi } from "./abi";

// The chain the PoC is deployed to. Phase 1 targets Sepolia.
export const chain = sepolia;

// Contract addresses come from the Ignition deployment; set them in
// frontend/.env.local after running `npx hardhat ignition deploy`.
export const registryAddress = process.env
  .NEXT_PUBLIC_REGISTRY_ADDRESS as `0x${string}` | undefined;

export const depositTokenAddress = process.env
  .NEXT_PUBLIC_DEPOSIT_TOKEN_ADDRESS as `0x${string}` | undefined;

// Block the contracts were deployed at — used as the lower bound for event
// queries so the dashboard does not scan the whole chain. Optional.
export const deployBlock = process.env.NEXT_PUBLIC_DEPLOY_BLOCK
  ? BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK)
  : 0n;

export const contractsConfigured = Boolean(
  registryAddress && depositTokenAddress,
);

export const registry = {
  address: registryAddress as `0x${string}`,
  abi: entityRegistryAbi,
} as const;

export const depositToken = {
  address: depositTokenAddress as `0x${string}`,
  abi: depositTokenAbi,
} as const;

// EntityType enum, mirrored from EntityRegistry.sol.
export const EntityType = { Internal: 0, Institutional: 1 } as const;
export const entityTypeLabel = (t: number): string =>
  t === EntityType.Institutional ? "Institutional" : "Internal";
