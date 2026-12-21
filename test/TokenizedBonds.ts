import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import { decodeFunctionData, getAddress, stringToHex, type Hex } from "viem";
import {
  BATCH_MODE,
  contractCall,
  deployBondSuite,
  encodeBatch,
  entryPointArtifact,
  executeBank,
} from "../scripts/bonds/suite.js";

describe("Tokenized bonds: upstream ERC-3643 + real ERC-4337 EntryPoint", async () => {
  const context = await network.create();
  const s = await deployBondSuite(context, { issue: true });
  const [owner, outsider] = await context.viem.getWalletClients();
  let snapshot = await context.networkHelpers.takeSnapshot();
  beforeEach(async () => {
    await snapshot.restore();
    snapshot = await context.networkHelpers.takeSnapshot();
  });
  const open = async (units = 10_000n) => {
    const now = (await s.client.getBlock()).timestamp;
    return executeBank(s, s.bankA.address, [
      contractCall(s.token, "approve", [s.market.address, units]),
      contractCall(s.market, "openOrder", [
        s.bankB.address,
        units,
        100_000n,
        now + 86_400n,
      ]),
    ]);
  };
  const settle = async () =>
    executeBank(s, s.bankB.address, [
      contractCall(s.cash, "approve", [s.market.address, 1_000_000_000n]),
      contractCall(s.market, "settleOrder", [0n]),
    ]);

  it("deploys the real T-REX registries, claims, and bounded issue", async () => {
    assert.equal(await s.token.read.totalSupply(), 10_000n);
    assert.equal(await s.token.read.decimals(), 0);
    assert.equal(
      getAddress((await s.token.read.identityRegistry()) as string),
      getAddress(s.registry.address),
    );
    assert.equal(
      getAddress((await s.compliance.read.getTokenBound()) as string),
      getAddress(s.token.address),
    );
    for (const account of [s.bankA.address, s.bankB.address, s.market.address])
      assert.equal(await s.registry.read.isVerified([account]), true);
    assert.equal(
      await s.registry.read.isVerified([outsider.account.address]),
      false,
    );
    await assert.rejects(s.market.write.issue());
    await assert.rejects(s.token.write.mint([s.bankA.address, 1n]));
  });

  it("executes approve + escrow through EntryPoint.handleOps and increments its nonce", async () => {
    await open();
    assert.equal(await s.entryPoint.read.getNonce([s.bankA.address, 0n]), 1n);
    assert.equal(await s.token.read.balanceOf([s.market.address]), 10_000n);
    assert.equal(await s.market.read.escrowedBonds([s.bankA.address]), 10_000n);
    assert.equal(await s.market.read.orderCount(), 1n);
  });

  it("settles both cash and bonds atomically through Bank B's ERC-4337 account", async () => {
    await open();
    await settle();
    assert.equal(await s.token.read.balanceOf([s.bankB.address]), 10_000n);
    assert.equal(await s.cash.read.balanceOf([s.bankB.address]), 0n);
    assert.equal(
      await s.cash.read.balanceOf([s.bankA.address]),
      1_211_500_000n,
    );
    assert.equal(await s.token.read.balanceOf([s.market.address]), 0n);
    assert.equal(await s.market.read.escrowedBonds([s.bankA.address]), 0n);
    await assert.rejects(settle());
  });

  it("rejects replayed user operations and invalid signatures at the real EntryPoint", async () => {
    const receipt = await open();
    const transaction = await s.client.getTransaction({
      hash: receipt.transactionHash,
    });
    const decoded = decodeFunctionData({
      abi: entryPointArtifact.abi,
      data: transaction.input,
    });
    const operations = decoded.args![0] as Record<string, unknown>[];
    await assert.rejects(
      s.entryPoint.write.handleOps([operations, owner.account.address]),
    );
    await assert.rejects(
      s.entryPoint.write.handleOps([
        [
          {
            ...operations[0],
            nonce: 1n,
            signature: `0x${"00".repeat(65)}` as Hex,
          },
        ],
        owner.account.address,
      ]),
    );
    assert.equal(await s.entryPoint.read.getNonce([s.bankA.address, 0n]), 1n);
    assert.equal(await s.market.read.orderCount(), 1n);
  });

  it("reverts the cash leg and the entire batch when recipient eligibility is removed", async () => {
    await open();
    await s.registry.write.deleteIdentity([s.bankB.address]);
    await assert.rejects(settle());
    assert.equal(
      await s.cash.read.balanceOf([s.bankB.address]),
      1_000_000_000n,
    );
    assert.equal(await s.token.read.balanceOf([s.market.address]), 10_000n);
    assert.equal(
      await s.cash.read.allowance([s.bankB.address, s.market.address]),
      0n,
    );
  });

  it("requires trusted claims, not just a wallet registry entry", async () => {
    await s.issuers.write.removeTrustedIssuer([s.claimIssuer.address]);
    assert.equal(await s.registry.read.isVerified([s.bankB.address]), false);
    await assert.rejects(
      executeBank(
        s,
        s.bankA.address,
        [contractCall(s.token, "transfer", [s.bankB.address, 1n])],
        false,
      ),
    );
  });

  it("rejects unauthorized execution, unapproved protocols, and direct EOA settlement", async () => {
    const outsiderAccount = await context.viem.getContractAt(
      "BankBondAccount",
      s.bankA.address,
      { client: { wallet: outsider } },
    );
    await assert.rejects(
      outsiderAccount.write.execute([
        BATCH_MODE,
        encodeBatch([contractCall(s.token, "approve", [s.market.address, 1n])]),
      ]),
    );
    await assert.rejects(
      outsiderAccount.write.setTargetAllowed([s.token.address, false]),
    );
    await assert.rejects(
      executeBank(
        s,
        s.bankA.address,
        [{ target: outsider.account.address, value: 0n, data: "0x" }],
        false,
      ),
    );
    await assert.rejects(
      s.market.write.openOrder([s.bankB.address, 1n, 100_000n, 9999999999n]),
    );
    await assert.rejects(
      s.market.write.issue([], { account: outsider.account }),
    );
  });

  it("retains escrow on failed payment and returns it on cancellation", async () => {
    await open();
    await assert.rejects(
      executeBank(
        s,
        s.bankB.address,
        [contractCall(s.market, "settleOrder", [0n])],
        false,
      ),
    );
    assert.equal(await s.token.read.balanceOf([s.market.address]), 10_000n);
    await executeBank(
      s,
      s.bankA.address,
      [contractCall(s.market, "cancelOrder", [0n])],
      false,
    );
    assert.equal(await s.token.read.balanceOf([s.bankA.address]), 10_000n);
    await assert.rejects(settle());
  });

  it("enforces expiry without losing escrowed positions", async () => {
    await open();
    await context.networkHelpers.time.increase(86_401);
    await assert.rejects(settle());
    await s.market.write.cancelOrder([0n]);
    assert.equal(await s.token.read.balanceOf([s.bankA.address]), 10_000n);
  });

  it("services annual coupons and redeems principal at maturity", async () => {
    await open();
    await settle();
    await executeBank(
      s,
      s.bankA.address,
      [contractCall(s.cash, "approve", [s.market.address, 1_211_500_000n])],
      false,
    );
    await assert.rejects(s.market.write.payCoupon());
    await assert.rejects(
      executeBank(
        s,
        s.bankB.address,
        [contractCall(s.market, "redeem", [1n])],
        false,
      ),
    );
    for (let period = 1; period <= 5; period++) {
      await context.networkHelpers.time.increaseTo(
        Number(await s.market.read.issuedAt()) + period * 365 * 86400,
      );
      await s.market.write.payCoupon();
      assert.equal(
        await s.cash.read.balanceOf([s.bankB.address]),
        BigInt(period) * 42_300_000n,
      );
    }
    await executeBank(
      s,
      s.bankB.address,
      [contractCall(s.market, "redeem", [10_000n])],
      false,
    );
    assert.equal(await s.token.read.totalSupply(), 0n);
    assert.equal(
      await s.cash.read.balanceOf([s.bankB.address]),
      1_211_500_000n,
    );
    await assert.rejects(s.market.write.payCoupon());
  });

  it("pledges bonds, funds a repo, and returns collateral on repayment", async () => {
    const due = (await s.client.getBlock()).timestamp + 7n * 86400n;
    await executeBank(
      s,
      s.bankA.address,
      [
        contractCall(s.token, "approve", [s.market.address, 100n]),
        contractCall(s.market, "openRepo", [
          s.bankB.address,
          100n,
          9_000_000n,
          9_090_000n,
          due,
        ]),
      ],
      false,
    );
    await executeBank(
      s,
      s.bankB.address,
      [
        contractCall(s.cash, "approve", [s.market.address, 9_000_000n]),
        contractCall(s.market, "fundRepo", [0n]),
      ],
      false,
    );
    await executeBank(
      s,
      s.bankA.address,
      [
        contractCall(s.cash, "approve", [s.market.address, 9_090_000n]),
        contractCall(s.market, "repayRepo", [0n]),
      ],
      false,
    );
    assert.equal(await s.token.read.balanceOf([s.bankA.address]), 10_000n);
    assert.equal(await s.market.read.escrowedBonds([s.bankA.address]), 0n);
    assert.equal(
      await s.cash.read.balanceOf([s.bankB.address]),
      1_000_090_000n,
    );
  });

  it("permits only the lender to claim overdue funded collateral", async () => {
    const due = (await s.client.getBlock()).timestamp + 86400n;
    await executeBank(
      s,
      s.bankA.address,
      [
        contractCall(s.token, "approve", [s.market.address, 100n]),
        contractCall(s.market, "openRepo", [
          s.bankB.address,
          100n,
          9_000_000n,
          9_090_000n,
          due,
        ]),
      ],
      false,
    );
    await executeBank(
      s,
      s.bankB.address,
      [
        contractCall(s.cash, "approve", [s.market.address, 9_000_000n]),
        contractCall(s.market, "fundRepo", [0n]),
      ],
      false,
    );
    await assert.rejects(
      executeBank(
        s,
        s.bankB.address,
        [contractCall(s.market, "closeRepo", [0n])],
        false,
      ),
    );
    await context.networkHelpers.time.increaseTo(Number(due) + 1);
    await assert.rejects(
      executeBank(
        s,
        s.bankA.address,
        [contractCall(s.market, "closeRepo", [0n])],
        false,
      ),
    );
    await executeBank(
      s,
      s.bankB.address,
      [contractCall(s.market, "closeRepo", [0n])],
      false,
    );
    assert.equal(await s.token.read.balanceOf([s.bankB.address]), 100n);
  });

  it("caps auditable proceeds allocations and rejects non-admin changes", async () => {
    const ref = stringToHex("PROGRAMME-001", { size: 32 });
    await s.market.write.allocateProceeds([ref, 500_000_000n]);
    assert.equal(await s.market.read.allocatedProceeds(), 500_000_000n);
    await assert.rejects(s.market.write.allocateProceeds([ref, 500_000_001n]));
    await assert.rejects(
      s.market.write.allocateProceeds([ref, 1n], { account: outsider.account }),
    );
  });
});
