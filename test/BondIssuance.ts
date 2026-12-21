import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import { parseEther, zeroHash } from "viem";
import { contractCall, deployBondSuite, executeBank } from "../scripts/bonds/suite.js";
import { sendSponsored, signSponsoredOperation } from "../scripts/bonds/sponsored.js";

describe("Explicit bond issuance", async () => {
  const context = await network.create();
  const s = await deployBondSuite(context, { issue: false });
  const [, relayer] = await context.viem.getWalletClients();
  const paymaster = await context.viem.deployContract("BondPaymaster", [
    s.entryPoint.address, s.bankA.address, s.bankB.address, s.token.address, s.cash.address, s.market.address,
  ]);
  await paymaster.write.deposit([], { value: parseEther("0.04") });
  let snapshot = await context.networkHelpers.takeSnapshot();
  beforeEach(async () => {
    await snapshot.restore();
    snapshot = await context.networkHelpers.takeSnapshot();
  });
  const issuance = async (expiry?: bigint) => [
    contractCall(s.market, "issue", []),
    contractCall(s.token, "approve", [s.market.address, 10_000n]),
    contractCall(s.market, "openOrder", [s.bankB.address, 10_000n, 100_000n, expiry ?? (await s.client.getBlock()).timestamp + 30n * 86400n]),
  ];

  it("starts empty, then issues and offers atomically with a sponsored Bank A signature", async () => {
    assert.equal(await s.token.read.totalSupply(), 0n);
    assert.equal(await s.market.read.issuedAt(), 0n);
    assert.equal(await s.market.read.orderCount(), 0n);
    const before = await paymaster.read.getDeposit();
    const { event } = await sendSponsored(s, paymaster.address, s.bankA.address, await issuance(), relayer);
    assert.equal(event.success, true);
    assert.equal(await s.token.read.totalSupply(), 10_000n);
    assert.equal(await s.token.read.balanceOf([s.market.address]), 10_000n);
    assert.equal(await s.market.read.orderCount(), 1n);
    assert.ok(await s.market.read.issuedAt() > 0n);
    assert.equal(before - await paymaster.read.getDeposit(), event.actualGasCost);
    await sendSponsored(s, paymaster.address, s.bankB.address, [
      contractCall(s.cash, "approve", [s.market.address, 1_000_000_000n]),
      contractCall(s.market, "settleOrder", [0n]),
    ], relayer);
    assert.equal(await s.token.read.balanceOf([s.bankB.address]), 10_000n);
  });

  it("rejects Bank B issuance, a duplicate issue and an incomplete issue/offer batch", async () => {
    await assert.rejects(executeBank(s, s.bankB.address, [contractCall(s.market, "issue", [])]));
    const failed = await sendSponsored(s, paymaster.address, s.bankA.address, await issuance(1n), relayer, 1_500_000n);
    assert.equal(failed.event.success, false);
    assert.equal(await s.token.read.totalSupply(), 0n);
    assert.equal(await s.market.read.issuedAt(), 0n);
    assert.equal(await s.market.read.orderCount(), 0n);
    await sendSponsored(s, paymaster.address, s.bankA.address, await issuance(), relayer);
    await assert.rejects(sendSponsored(s, paymaster.address, s.bankA.address, await issuance(), relayer));
    assert.equal(await s.token.read.totalSupply(), 10_000n);
    assert.equal(await s.market.read.orderCount(), 1n);
  });

  it("refuses paymaster sponsorship for Bank B issuance", async () => {
    const { packed } = await signSponsoredOperation(s, paymaster.address, s.bankA.address, await issuance());
    await assert.rejects(s.client.simulateContract({
      address: paymaster.address,
      abi: paymaster.abi,
      functionName: "validatePaymasterUserOp",
      args: [{ ...packed, sender: s.bankB.address }, zeroHash, 1n],
      account: s.entryPoint.address,
    }));
    assert.equal(await s.token.read.totalSupply(), 0n);
  });
});
