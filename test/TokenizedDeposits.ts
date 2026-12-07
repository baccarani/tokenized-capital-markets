import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { getAddress, stringToHex } from "viem";

// XYZD has 2 decimals (CAD cents); express amounts in dollars.
const cad = (dollars: number): bigint => BigInt(Math.round(dollars * 100));
const ref = (label: string) => stringToHex(label, { size: 32 });
// Decoded event args are checksummed; checksum expected addresses to match.
const sum = (address: string) => getAddress(address);

const EntityType = { Internal: 0, Institutional: 1 } as const;

describe("Tokenized Deposits — Phase 1 internal treasury", async function () {
  const { viem } = await network.create();
  const [admin, treasury, entityA, entityB, outsider] =
    await viem.getWalletClients();

  // Deploy a fresh registry + token, grant TREASURY_ROLE, and return contract
  // handles bound to the relevant signer (suffix T = XYZ Treasury).
  async function deploy() {
    const registry = await viem.deployContract("EntityRegistry");
    const token = await viem.deployContract("DepositToken", [registry.address]);

    const treasuryRole = await registry.read.TREASURY_ROLE();
    await registry.write.grantRole([treasuryRole, treasury.account.address]);

    const registryT = await viem.getContractAt(
      "EntityRegistry",
      registry.address,
      { client: { wallet: treasury } },
    );
    const tokenT = await viem.getContractAt("DepositToken", token.address, {
      client: { wallet: treasury },
    });
    return { registry, token, registryT, tokenT };
  }

  // Register the two standard internal entities used across tests.
  async function deployWithEntities() {
    const ctx = await deploy();
    await ctx.registryT.write.registerEntity([
      entityA.account.address,
      "XYZ Capital Markets",
      EntityType.Internal,
    ]);
    await ctx.registryT.write.registerEntity([
      entityB.account.address,
      "XYZ Wealth Management",
      EntityType.Internal,
    ]);
    return ctx;
  }

  it("registers an entity and tokenizes an off-chain deposit", async function () {
    const { token, registryT, tokenT } = await deploy();

    await registryT.write.registerEntity([
      entityA.account.address,
      "XYZ Capital Markets",
      EntityType.Internal,
    ]);

    await viem.assertions.emitWithArgs(
      tokenT.write.mint([entityA.account.address, cad(10_000), ref("CORE-MINT-1")]),
      token,
      "DepositMinted",
      [sum(entityA.account.address), cad(10_000), ref("CORE-MINT-1")],
    );

    assert.equal(await token.read.balanceOf([entityA.account.address]), cad(10_000));
    assert.equal(await token.read.totalSupply(), cad(10_000));
  });

  it("moves liquidity between entities in a single transfer", async function () {
    const { token, tokenT } = await deployWithEntities();
    await tokenT.write.mint([entityA.account.address, cad(10_000), ref("CORE-MINT-2")]);

    const tokenA = await viem.getContractAt("DepositToken", token.address, {
      client: { wallet: entityA },
    });
    await tokenA.write.transfer([entityB.account.address, cad(2_500)]);

    assert.equal(await token.read.balanceOf([entityA.account.address]), cad(7_500));
    assert.equal(await token.read.balanceOf([entityB.account.address]), cad(2_500));
  });

  it("lets treasury rebalance liquidity without an allowance", async function () {
    const { token, tokenT } = await deployWithEntities();
    await tokenT.write.mint([entityA.account.address, cad(10_000), ref("CORE-MINT-3")]);

    await viem.assertions.emitWithArgs(
      tokenT.write.rebalance([
        entityA.account.address,
        entityB.account.address,
        cad(4_000),
        ref("SWEEP-1"),
      ]),
      token,
      "LiquidityRebalanced",
      [
        sum(entityA.account.address),
        sum(entityB.account.address),
        cad(4_000),
        ref("SWEEP-1"),
      ],
    );

    assert.equal(await token.read.balanceOf([entityA.account.address]), cad(6_000));
    assert.equal(await token.read.balanceOf([entityB.account.address]), cad(4_000));
  });

  it("redeems deposits by burning tokens", async function () {
    const { token, tokenT } = await deployWithEntities();
    await tokenT.write.mint([entityA.account.address, cad(10_000), ref("CORE-MINT-4")]);

    await tokenT.write.burn([entityA.account.address, cad(3_000), ref("REDEEM-1")]);

    assert.equal(await token.read.balanceOf([entityA.account.address]), cad(7_000));
    assert.equal(await token.read.totalSupply(), cad(7_000));
  });

  it("rejects minting to an unregistered address", async function () {
    const { token, tokenT } = await deploy();

    await viem.assertions.revertWithCustomError(
      tokenT.write.mint([outsider.account.address, cad(1_000), ref("BAD-MINT")]),
      token,
      "EntityNotActive",
    );
  });

  it("rejects transfers to a suspended entity", async function () {
    const { token, registryT, tokenT } = await deployWithEntities();
    await tokenT.write.mint([entityA.account.address, cad(5_000), ref("CORE-MINT-5")]);
    await registryT.write.setEntityActive([entityB.account.address, false]);

    const tokenA = await viem.getContractAt("DepositToken", token.address, {
      client: { wallet: entityA },
    });
    await viem.assertions.revertWithCustomError(
      tokenA.write.transfer([entityB.account.address, cad(100)]),
      token,
      "EntityNotActive",
    );
  });

  it("rejects mint and rebalance from a non-treasury caller", async function () {
    const { token } = await deployWithEntities();

    const tokenOutsider = await viem.getContractAt("DepositToken", token.address, {
      client: { wallet: outsider },
    });
    await viem.assertions.revertWithCustomError(
      tokenOutsider.write.mint([entityA.account.address, cad(1_000), ref("X")]),
      token,
      "NotTreasury",
    );
    await viem.assertions.revertWithCustomError(
      tokenOutsider.write.rebalance([
        entityA.account.address,
        entityB.account.address,
        cad(1),
        ref("X"),
      ]),
      token,
      "NotTreasury",
    );
  });

  it("rejects entity registration from a non-treasury caller", async function () {
    const { registry } = await deploy();

    // `registry` is bound to admin, who holds DEFAULT_ADMIN_ROLE but not TREASURY_ROLE.
    await viem.assertions.revertWithCustomError(
      registry.write.registerEntity([
        entityA.account.address,
        "Rogue Entity",
        EntityType.Internal,
      ]),
      registry,
      "AccessControlUnauthorizedAccount",
    );
  });

  it("lets treasury rename a registered entity", async function () {
    const { registry, registryT } = await deployWithEntities();

    await viem.assertions.emitWithArgs(
      registryT.write.setEntityName([
        entityA.account.address,
        "XYZ Markets (renamed)",
      ]),
      registry,
      "EntityNameChanged",
      [sum(entityA.account.address), "XYZ Markets (renamed)"],
    );

    const entity = await registry.read.getEntity([entityA.account.address]);
    assert.equal(entity.name, "XYZ Markets (renamed)");
  });

  it("rejects renaming an unregistered address", async function () {
    const { registry, registryT } = await deploy();

    await viem.assertions.revertWithCustomError(
      registryT.write.setEntityName([outsider.account.address, "Nobody"]),
      registry,
      "NotRegistered",
    );
  });

  it("rejects renaming from a non-treasury caller", async function () {
    const { registry } = await deployWithEntities();

    // `registry` is bound to admin, who lacks TREASURY_ROLE.
    await viem.assertions.revertWithCustomError(
      registry.write.setEntityName([entityA.account.address, "Rogue Rename"]),
      registry,
      "AccessControlUnauthorizedAccount",
    );
  });

  it("lets treasury deregister a registered entity", async function () {
    const { registry, registryT } = await deployWithEntities();

    await viem.assertions.emitWithArgs(
      registryT.write.deregisterEntity([entityA.account.address]),
      registry,
      "EntityDeregistered",
      [sum(entityA.account.address)],
    );

    assert.equal(await registry.read.isRegistered([entityA.account.address]), false);
  });

  it("rejects deregistering an unregistered address", async function () {
    const { registry, registryT } = await deploy();

    await viem.assertions.revertWithCustomError(
      registryT.write.deregisterEntity([outsider.account.address]),
      registry,
      "NotRegistered",
    );
  });

  it("rejects deregistering from a non-treasury caller", async function () {
    const { registry } = await deployWithEntities();

    // `registry` is bound to admin, who lacks TREASURY_ROLE.
    await viem.assertions.revertWithCustomError(
      registry.write.deregisterEntity([entityA.account.address]),
      registry,
      "AccessControlUnauthorizedAccount",
    );
  });

  it("allows a deregistered address to be registered again", async function () {
    const { registry, registryT } = await deployWithEntities();

    await registryT.write.deregisterEntity([entityA.account.address]);
    await registryT.write.registerEntity([
      entityA.account.address,
      "XYZ Capital Markets (re-onboarded)",
      EntityType.Internal,
    ]);

    assert.equal(await registry.read.isRegistered([entityA.account.address]), true);
    const entity = await registry.read.getEntity([entityA.account.address]);
    assert.equal(entity.name, "XYZ Capital Markets (re-onboarded)");
  });
});
