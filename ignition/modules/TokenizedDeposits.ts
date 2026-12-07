import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys the Phase 1 internal-treasury PoC: the EntityRegistry and the
// DepositToken (XYZD), then grants TREASURY_ROLE to the XYZ Treasury account.
//
// The deploying account (index 0) holds DEFAULT_ADMIN_ROLE and is also granted
// TREASURY_ROLE. Using index 0 keeps this working on networks with a single
// funded account, such as Sepolia.
export default buildModule("TokenizedDepositsModule", (m) => {
  const treasury = m.getAccount(0);

  const registry = m.contract("EntityRegistry");
  const token = m.contract("DepositToken", [registry]);

  const treasuryRole = m.staticCall(registry, "TREASURY_ROLE");
  m.call(registry, "grantRole", [treasuryRole, treasury]);

  return { registry, token };
});
