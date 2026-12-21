import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, parseEther, zeroHash } from "viem";
import {
  contractCall,
  deployBondSuite,
  executeBank,
} from "../scripts/bonds/suite.js";
import {
  sendSponsored,
  signSponsoredOperation,
} from "../scripts/bonds/sponsored.js";

describe("Bond paymaster: bounded sponsorship through real EntryPoint", async () => {
  const context = await network.create();
  const s = await deployBondSuite(context, { issue: true });
  const [owner, relayer] = await context.viem.getWalletClients();
  const paymaster = await context.viem.deployContract("BondPaymaster", [
    s.entryPoint.address,
    s.bankA.address,
    s.bankB.address,
    s.token.address,
    s.cash.address,
    s.market.address,
  ]);
  await paymaster.write.deposit([], { value: parseEther("0.04") });
  await paymaster.write.addStake([86400], { value: parseEther("0.005") });
  let snapshot = await context.networkHelpers.takeSnapshot();
  beforeEach(async () => {
    await snapshot.restore();
    snapshot = await context.networkHelpers.takeSnapshot();
  });
  const approval = () => [
    contractCall(s.cash, "approve", [s.market.address, 0n]),
  ];

  it("pays gas from the sponsor with zero bank prefund and a zero-ETH signing wallet", async () => {
    await s.bankA.write.setTargetAllowed([s.entryPoint.address, true]);
    const deposit = (await s.entryPoint.read.balanceOf([
      s.bankA.address,
    ])) as bigint;
    await executeBank(
      s,
      s.bankA.address,
      [
        contractCall(s.entryPoint, "withdrawTo", [
          owner.account.address,
          deposit,
        ]),
      ],
      false,
    );
    await context.networkHelpers.setBalance(owner.account.address, 0n);
    const before = await paymaster.read.getDeposit();
    const { event } = await sendSponsored(
      s,
      paymaster.address,
      s.bankA.address,
      approval(),
      relayer,
    );
    assert.equal(event.success, true);
    assert.equal(getAddress(event.paymaster), getAddress(paymaster.address));
    assert.equal(await s.entryPoint.read.balanceOf([s.bankA.address]), 0n);
    assert.equal(
      await s.client.getBalance({ address: owner.account.address }),
      0n,
    );
    assert.equal(
      before - (await paymaster.read.getDeposit()),
      event.actualGasCost,
    );
  });

  it("sponsors approve + escrow and approve + atomic settlement for both banks", async () => {
    const expiry = (await s.client.getBlock()).timestamp + 86400n;
    const a = await sendSponsored(
      s,
      paymaster.address,
      s.bankA.address,
      [
        contractCall(s.token, "approve", [s.market.address, 10_000n]),
        contractCall(s.market, "openOrder", [
          s.bankB.address,
          10_000n,
          100_000n,
          expiry,
        ]),
      ],
      relayer,
    );
    const b = await sendSponsored(
      s,
      paymaster.address,
      s.bankB.address,
      [
        contractCall(s.cash, "approve", [s.market.address, 1_000_000_000n]),
        contractCall(s.market, "settleOrder", [0n]),
      ],
      relayer,
    );
    assert.ok(a.event.success && b.event.success);
    assert.equal(await s.token.read.balanceOf([s.bankB.address]), 10_000n);
    assert.equal(await s.cash.read.balanceOf([s.bankB.address]), 0n);
  });

  it("rejects calls to the validation hook outside EntryPoint", async () => {
    const { packed } = await signSponsoredOperation(
      s,
      paymaster.address,
      s.bankA.address,
      approval(),
    );
    await assert.rejects(
      paymaster.write.validatePaymasterUserOp([packed, zeroHash, 1n]),
    );
  });

  it("rejects unrelated accounts and sponsorship exceeding its budget", async () => {
    const { packed } = await signSponsoredOperation(
      s,
      paymaster.address,
      s.bankA.address,
      approval(),
    );
    const validate = (op = packed, maxCost = 1n) =>
      s.client.simulateContract({
        address: paymaster.address,
        abi: paymaster.abi,
        functionName: "validatePaymasterUserOp",
        args: [op, zeroHash, maxCost],
        account: s.entryPoint.address,
      });
    await assert.rejects(
      validate({ ...packed, sender: relayer.account.address }),
    );
    await assert.rejects(validate(packed, parseEther("0.006")));
    await assert.rejects(validate({ ...packed, initCode: "0x1234" }));
  });

  it("rejects approvals to other spenders and unsponsored token transfers", async () => {
    for (const calls of [
      [contractCall(s.cash, "approve", [relayer.account.address, 1n])],
      [contractCall(s.token, "transfer", [s.bankB.address, 1n])],
      [contractCall(s.cash, "approve", [s.market.address, 1_211_500_001n])],
    ]) {
      const before = await paymaster.read.getDeposit();
      await assert.rejects(
        sendSponsored(s, paymaster.address, s.bankA.address, calls, relayer),
      );
      assert.equal(await paymaster.read.getDeposit(), before);
    }
  });

  it("permits only the sponsor owner to pause or withdraw sponsorship", async () => {
    const outsider = await context.viem.getContractAt(
      "BondPaymaster",
      paymaster.address,
      { client: { wallet: relayer } },
    );
    await assert.rejects(outsider.write.setSponsorshipEnabled([false]));
    await assert.rejects(
      outsider.write.withdrawTo([relayer.account.address, 1n]),
    );
    await paymaster.write.setSponsorshipEnabled([false]);
    await assert.rejects(
      sendSponsored(s, paymaster.address, s.bankA.address, approval(), relayer),
    );
  });

  it("charges the sponsor, never the bank, if a valid sponsored operation fails execution", async () => {
    const bankBefore = await s.entryPoint.read.balanceOf([s.bankA.address]);
    const before = await paymaster.read.getDeposit();
    const { event } = await sendSponsored(
      s,
      paymaster.address,
      s.bankA.address,
      [contractCall(s.market, "cancelOrder", [99n])],
      relayer,
      800_000n,
    );
    assert.equal(event.success, false);
    assert.equal(
      before - (await paymaster.read.getDeposit()),
      event.actualGasCost,
    );
    assert.equal(
      await s.entryPoint.read.balanceOf([s.bankA.address]),
      bankBefore,
    );
  });
});
