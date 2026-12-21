"use client";

import { useState, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { encodeFunctionData, formatUnits, parseUnits, stringToHex } from "viem";
import { Badge, Button, Card, inputClass, Labeled } from "@/components/ui";
import { useTx } from "@/lib/useTx";
import { bondCashAbi, bondMarketAbi, bondTokenAbi } from "@/lib/bonds/abi";
import { bondBindings, bondDeployment } from "@/lib/bonds/config";
import { useBondDashboard } from "@/lib/bonds/hooks";
import { useBondOperation, type BondCall } from "@/lib/bonds/actions";

const money = (value: bigint) =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
    Number(formatUnits(value, 2)),
  );
const count = (value: bigint) => value.toLocaleString("en-CA");
const date = (value: bigint) =>
  value === 0n
    ? "—"
    : new Date(Number(value) * 1000).toLocaleDateString("en-CA", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
const same = (a?: string, b?: string) =>
  Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const bankName = (account: string) =>
  same(account, bondDeployment?.bankA) ? "Canadian Bank A" : "Canadian Bank B";
type Bank = "A" | "B";

function Explorer({
  address,
  tx = false,
  children,
}: {
  address: string;
  tx?: boolean;
  children?: ReactNode;
}) {
  return (
    <a
      className="font-mono text-xs text-blue-600 hover:underline"
      href={`https://sepolia.etherscan.io/${tx ? "tx" : "address"}/${address}`}
      target="_blank"
      rel="noreferrer"
    >
      {children ?? `${address.slice(0, 6)}…${address.slice(-4)}`}{" "}
      <span aria-hidden="true">↗</span>
    </a>
  );
}
export function BondTools({
  view,
  sponsorshipAvailable,
}: {
  view: "trading" | "repo" | "servicing" | "contracts";
  sponsorshipAvailable: boolean;
}) {
  const { address, chainId, isConnected } = useAccount();
  const query = useBondDashboard();
  const op = useBondOperation();
  const tx = useTx();
  const tab = view;
  const [seller, setSeller] = useState<Bank>(() =>
    query.data && query.data.bondsB > query.data.bondsA ? "B" : "A",
  );
  const [units, setUnits] = useState("100");
  const [price, setPrice] = useState("1000.00");
  const [principal, setPrincipal] = useState("90000.00");
  const [repayment, setRepayment] = useState("90900.00");
  const [allocationRef, setAllocationRef] = useState("");
  const [allocationAmount, setAllocationAmount] = useState("");
  const [formError, setFormError] = useState("");
  const d = bondDeployment;
  const c = bondBindings;
  const data = query.data;
  const busy = op.pending || tx.status === "pending";
  const connected = isConnected && chainId === 11155111;
  const owns = (bank: Bank) =>
    connected &&
    sponsorshipAvailable &&
    same(address, bank === "A" ? data?.ownerA : data?.ownerB);
  const admin = connected && same(address, data?.issuer);
  const account = (bank: Bank) => (bank === "A" ? d!.bankA : d!.bankB);
  const bankFor = (value: string): Bank => (same(value, d?.bankA) ? "A" : "B");
  const cashApprove = (amount: bigint): BondCall => ({
    target: d!.cash,
    value: 0n,
    data: encodeFunctionData({
      abi: bondCashAbi,
      functionName: "approve",
      args: [d!.market, amount],
    }),
  });
  const bondApprove = (amount: bigint): BondCall => ({
    target: d!.token,
    value: 0n,
    data: encodeFunctionData({
      abi: bondTokenAbi,
      functionName: "approve",
      args: [d!.market, amount],
    }),
  });
  const marketCall = (
    fn:
      | "settleOrder"
      | "cancelOrder"
      | "fundRepo"
      | "repayRepo"
      | "closeRepo"
      | "redeem",
    id: bigint,
  ): BondCall => ({
    target: d!.market,
    value: 0n,
    data: encodeFunctionData({
      abi: bondMarketAbi,
      functionName: fn,
      args: [id],
    }),
  });
  const run = (action: () => void) => {
    try {
      setFormError("");
      action();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Check the form values.",
      );
    }
  };
  const parseBonds = () => {
    if (!/^\d+$/.test(units) || BigInt(units) < 1n || BigInt(units) > 10_000n)
      throw new Error("Enter a whole number of bonds between 1 and 10,000.");
    return BigInt(units);
  };
  const parseCash = (text: string) => {
    if (!/^\d+(\.\d{1,2})?$/.test(text) || parseUnits(text, 2) <= 0n)
      throw new Error(
        "Enter a positive CAD amount with at most two decimal places.",
      );
    return parseUnits(text, 2);
  };
  const createOrder = () =>
    run(() => {
      const amount = parseBonds();
      const unitPrice = parseCash(price);
      if (amount > (seller === "A" ? data!.bondsA : data!.bondsB))
        throw new Error("Insufficient available bonds in this account.");
      void op.send(
        account(seller),
        [
          bondApprove(amount),
          {
            target: d!.market,
            value: 0n,
            data: encodeFunctionData({
              abi: bondMarketAbi,
              functionName: "openOrder",
              args: [
                account(seller === "A" ? "B" : "A"),
                amount,
                unitPrice,
                data!.timestamp + 86400n,
              ],
            }),
          },
        ],
        "Sell order",
      );
    });
  const createRepo = () =>
    run(() => {
      const amount = parseBonds();
      const loan = parseCash(principal);
      const repay = parseCash(repayment);
      if (repay < loan) throw new Error("Repayment must cover the principal.");
      if (amount > (seller === "A" ? data!.bondsA : data!.bondsB))
        throw new Error("Insufficient available collateral.");
      void op.send(
        account(seller),
        [
          bondApprove(amount),
          {
            target: d!.market,
            value: 0n,
            data: encodeFunctionData({
              abi: bondMarketAbi,
              functionName: "openRepo",
              args: [
                account(seller === "A" ? "B" : "A"),
                amount,
                loan,
                repay,
                data!.timestamp + 7n * 86400n,
              ],
            }),
          },
        ],
        "Collateral pledge",
      );
    });
  const bankSelect = (
    <Labeled label={tab === "repo" ? "Borrowing bank" : "Selling bank"}>
      <select
        className={inputClass}
        value={seller}
        onChange={(event) => setSeller(event.target.value as Bank)}
      >
        <option value="A">Canadian Bank A</option>
        <option value="B">Canadian Bank B</option>
      </select>
    </Labeled>
  );
  const unitsInput = (
    <Labeled label="Whole bonds">
      <input
        className={inputClass}
        inputMode="numeric"
        value={units}
        onChange={(event) => setUnits(event.target.value)}
      />
    </Labeled>
  );

  return !d || !c || !data ? (
    <p className="text-sm text-slate-500">Loading bond tools…</p>
  ) : (
    <div className="space-y-5">
      {(op.message || tx.message || formError) && (
        <div
          role="status"
          className={`rounded-lg border p-4 text-sm ${formError || op.status === "error" || tx.status === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-blue-100 bg-blue-50 text-blue-800"}`}
        >
          {formError && <p>{formError}</p>}
          {op.message && (
            <p>
              {op.message}{" "}
              {op.hash && (
                <Explorer tx address={op.hash}>
                  View receipt
                </Explorer>
              )}
            </p>
          )}
          {tx.message && <p>{tx.message}</p>}
        </div>
      )}
      {view === "servicing" && (
        <p className="text-xs leading-5 text-slate-500">
          Bank-account actions use sponsored gas. Issuer-only coupon payments
          and allocation records are maintenance transactions paid by the issuer
          wallet.
        </p>
      )}
      <section
        aria-label="Bond tools"
        id={`panel-${tab}`}
        className="space-y-6"
      >
        {tab === "trading" && (
          <>
            <Card
              title="Primary issuance & secondary orders"
              subtitle={`${count(data.orderCount)} orders recorded · latest 50 at most`}
              action={<Badge tone="green">10,000 bonds issued</Badge>}
            >
              <div className="space-y-3">
                {data.orders.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No sell orders yet. Offer available bonds below.
                  </p>
                )}
                {data.orders.map(({ id, value: order }) => {
                  const [orderSeller, buyer, bonds, payment, expiry, state] =
                    order;
                  const buyerBank = bankFor(buyer);
                  const buyerCash = buyerBank === "A" ? data.cashA : data.cashB;
                  return (
                    <div
                      key={id.toString()}
                      className="rounded-lg border border-slate-200 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold">
                              {id === 0n
                                ? "Primary issuance"
                                : "Secondary order"}{" "}
                              #{id.toString()}
                            </p>
                            <Badge
                              tone={
                                state === 1
                                  ? "green"
                                  : state === 0
                                    ? "blue"
                                    : "slate"
                              }
                            >
                              {state === 0
                                ? data.timestamp > expiry
                                  ? "Expired"
                                  : "Awaiting settlement"
                                : state === 1
                                  ? "Settled"
                                  : "Cancelled"}
                            </Badge>
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            {bankName(orderSeller)} → {bankName(buyer)} ·
                            expires {date(expiry)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{money(payment)}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {count(bonds)} bonds · {money(payment / bonds)} each
                          </p>
                        </div>
                      </div>
                      {state === 0 && (
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <Button
                            disabled={
                              busy ||
                              !owns(buyerBank) ||
                              data.timestamp > expiry ||
                              buyerCash < payment ||
                              !data.verifiedA ||
                              !data.verifiedB ||
                              data.paused
                            }
                            onClick={() =>
                              void op.send(
                                buyer,
                                [
                                  cashApprove(payment),
                                  marketCall("settleOrder", id),
                                ],
                                "Delivery versus payment",
                              )
                            }
                          >
                            Accept as Bank {buyerBank}
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={busy || !owns(bankFor(orderSeller))}
                            onClick={() =>
                              void op.send(
                                orderSeller,
                                [marketCall("cancelOrder", id)],
                                "Order cancellation",
                              )
                            }
                          >
                            Cancel & release bonds
                          </Button>
                          {buyerCash < payment && (
                            <span className="text-xs text-amber-700">
                              Buyer needs more demo cash.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
            <Card
              title="Create a sell order"
              subtitle="Bonds enter escrow. Payment occurs only when the counterparty accepts."
            >
              <div className="grid gap-4 sm:grid-cols-3">
                {bankSelect}
                {unitsInput}
                <Labeled label="Price per bond · CAD">
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                  />
                </Labeled>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  onClick={createOrder}
                  disabled={
                    !owns(seller) ||
                    busy ||
                    data.paused ||
                    data.timestamp >= data.maturity
                  }
                >
                  Offer bonds
                </Button>
                <span className="text-xs text-slate-400">
                  24-hour order · counterparty is the other bank
                </span>
              </div>
            </Card>
          </>
        )}
        {tab === "repo" && (
          <>
            <Card
              title="Repo-style collateral financing"
              subtitle="Seven-day term. Bonds stay in escrow until repayment or an overdue claim."
            >
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {bankSelect}
                {unitsInput}
                <Labeled label="Principal · CAD">
                  <input
                    className={inputClass}
                    value={principal}
                    onChange={(event) => setPrincipal(event.target.value)}
                  />
                </Labeled>
                <Labeled label="Repayment · CAD">
                  <input
                    className={inputClass}
                    value={repayment}
                    onChange={(event) => setRepayment(event.target.value)}
                  />
                </Labeled>
              </div>
              <Button
                className="mt-4"
                disabled={
                  !owns(seller) || busy || data.timestamp >= data.maturity
                }
                onClick={createRepo}
              >
                Pledge bonds
              </Button>
              <p className="mt-3 text-xs leading-5 text-slate-400">
                Illustrative terms. The other bank explicitly funds the offer.
                This models collateralized financing, with no margin calls or
                legal repo documentation.
              </p>
            </Card>
            <Card
              title="Collateral positions"
              subtitle={`${count(data.repoCount)} records · latest 50 at most`}
            >
              <div className="space-y-3">
                {data.repos.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No collateral positions have been opened.
                  </p>
                )}
                {data.repos.map(({ id, value: repo }) => {
                  const [
                    borrower,
                    lender,
                    collateral,
                    loan,
                    repay,
                    due,
                    state,
                  ] = repo;
                  const borrowerBank = bankFor(borrower);
                  const lenderBank = bankFor(lender);
                  return (
                    <div
                      key={id.toString()}
                      className="rounded-lg border border-slate-200 p-4"
                    >
                      <div className="flex flex-wrap justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold">
                            Position #{id.toString()}{" "}
                            <Badge tone={state === 2 ? "green" : "slate"}>
                              {
                                [
                                  "Offered",
                                  "Funded",
                                  "Repaid",
                                  "Defaulted",
                                  "Cancelled",
                                ][state]
                              }
                            </Badge>
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            {bankName(borrower)} borrows from {bankName(lender)}{" "}
                            · {count(collateral)} bonds pledged
                          </p>
                        </div>
                        <p className="text-xs leading-6 text-slate-500">
                          Principal {money(loan)} · repayment {money(repay)}
                          <br />
                          Due {date(due)}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {state === 0 && (
                          <>
                            <Button
                              disabled={
                                !owns(lenderBank) ||
                                busy ||
                                data.timestamp >= due
                              }
                              onClick={() =>
                                void op.send(
                                  lender,
                                  [
                                    cashApprove(loan),
                                    marketCall("fundRepo", id),
                                  ],
                                  "Repo funding",
                                )
                              }
                            >
                              Fund as Bank {lenderBank}
                            </Button>
                            <Button
                              variant="ghost"
                              disabled={!owns(borrowerBank) || busy}
                              onClick={() =>
                                void op.send(
                                  borrower,
                                  [marketCall("closeRepo", id)],
                                  "Collateral release",
                                )
                              }
                            >
                              Cancel offer
                            </Button>
                          </>
                        )}
                        {state === 1 &&
                          (data.timestamp <= due ? (
                            <Button
                              disabled={!owns(borrowerBank) || busy}
                              onClick={() =>
                                void op.send(
                                  borrower,
                                  [
                                    cashApprove(repay),
                                    marketCall("repayRepo", id),
                                  ],
                                  "Repo repayment",
                                )
                              }
                            >
                              Repay & recover bonds
                            </Button>
                          ) : (
                            <Button
                              disabled={!owns(lenderBank) || busy}
                              onClick={() =>
                                void op.send(
                                  lender,
                                  [marketCall("closeRepo", id)],
                                  "Overdue collateral claim",
                                )
                              }
                            >
                              Claim overdue collateral
                            </Button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </>
        )}
        {tab === "servicing" && (
          <>
            <div className="grid gap-6 xl:grid-cols-2">
              <Card
                title="Coupon servicing"
                subtitle="Annual payments based on holdings at the payment transaction."
              >
                <dl className="space-y-3 text-sm">
                  {[
                    ["Next coupon", data.issuedAt === 0n ? "After issuance" : date(data.nextCouponAt)],
                    ["Periods paid", `${data.couponsPaid} / 5`],
                    ["Issuer cash reserve", money(data.cashA)],
                    ["Servicing allowance", money(data.servicingAllowance)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-slate-500">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    disabled={!owns("A") || busy}
                    onClick={() =>
                      void op.send(
                        d.bankA,
                        [cashApprove(1_211_500_000n)],
                        "Servicing authorization",
                      )
                    }
                  >
                    Approve servicing reserve
                  </Button>
                  <Button
                    disabled={
                      !admin ||
                      busy ||
                      data.nextCouponAt === 0n ||
                      data.timestamp < data.nextCouponAt
                    }
                    onClick={() =>
                      void tx.send(
                        { ...c.market, functionName: "payCoupon" },
                        "Coupon payment",
                      )
                    }
                  >
                    Pay due coupon
                  </Button>
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-400">
                  Escrowed positions belong to their seller or borrower until
                  settlement. Bank A retains its own entitlement. Historical
                  record-date snapshots and automatic scheduling are not
                  configured.
                </p>
              </Card>
              <Card
                title="Maturity & redemption"
                subtitle="All five coupon periods must be serviced before principal redemption."
              >
                <p className="mb-4 text-sm leading-6 text-slate-600">
                  {data.issuedAt === 0n ? "Matures five years from issuance" : `Matures ${date(data.maturity)}`}. Redemption burns the holder’s
                  bonds and transfers principal from Bank A atomically.
                </p>
                {unitsInput}
                <Button
                  className="mt-4"
                  disabled={
                    !owns("B") ||
                    busy ||
                    data.timestamp < data.maturity ||
                    data.couponsPaid !== 5n
                  }
                  onClick={() =>
                    run(
                      () =>
                        void op.send(
                          d.bankB,
                          [marketCall("redeem", parseBonds())],
                          "Principal redemption",
                        ),
                    )
                  }
                >
                  Redeem from Bank B
                </Button>
                <p className="mt-3 text-xs text-slate-400">
                  Sepolia uses real block time; future actions remain
                  unavailable until due.
                </p>
              </Card>
            </div>
            <Card
              title="Proceeds allocation register"
              subtitle="Allocation records are auditable references and do not move cash."
            >
              <p className="mb-4 text-sm text-slate-500">
                Recorded {money(data.allocated)} of the $10,000,000.00 issue.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Labeled label="Programme reference · 32 UTF-8 bytes maximum">
                  <input
                    className={inputClass}
                    value={allocationRef}
                    onChange={(event) => setAllocationRef(event.target.value)}
                    placeholder="PROGRAMME-001"
                  />
                </Labeled>
                <Labeled label="Allocation · CAD">
                  <input
                    className={inputClass}
                    value={allocationAmount}
                    onChange={(event) =>
                      setAllocationAmount(event.target.value)
                    }
                    placeholder="250000.00"
                  />
                </Labeled>
              </div>
              <Button
                className="mt-4"
                disabled={!admin || busy}
                onClick={() =>
                  run(() => {
                    if (
                      !allocationRef.trim() ||
                      new TextEncoder().encode(allocationRef.trim()).length > 32
                    )
                      throw new Error("Enter a reference of 1–32 UTF-8 bytes.");
                    void tx.send(
                      {
                        ...c.market,
                        functionName: "allocateProceeds",
                        args: [
                          stringToHex(allocationRef.trim(), {
                            size: 32,
                          }),
                          parseCash(allocationAmount),
                        ],
                      },
                      "Proceeds allocation",
                    );
                  })
                }
              >
                Record allocation
              </Button>
            </Card>
          </>
        )}
        {tab === "contracts" && (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card
              title="Deployed contracts"
              subtitle="Separate from the existing XYZD deposit contracts"
            >
              <div className="space-y-4">
                {[
                  ["ERC-3643 bond token", d.token],
                  ["Identity registry", d.registry],
                  ["Modular compliance", d.compliance],
                  ["Demo settlement cash", d.cash],
                  ["DvP & servicing", d.market],
                  ["Canadian Bank A account", d.bankA],
                  ["Canadian Bank B account", d.bankB],
                  ["Canonical EntryPoint v0.8", d.entryPoint],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-500">{label}</span>
                    <Explorer address={value} />
                  </div>
                ))}
              </div>
              <p className="mt-5 text-xs text-slate-400">
                Escrow identity{" "}
                {data.verifiedEscrow ? "verified" : "not verified"} · Token{" "}
                {data.paused ? "paused" : "active"}
              </p>
            </Card>
            <Card
              title="ERC-4337 execution receipts"
              subtitle="Signed user operations submitted through EntryPoint.handleOps"
            >
              <div className="space-y-3">
                {data.operations.map((event) => (
                  <div
                    key={`${event.transactionHash}-${event.logIndex}`}
                    className="rounded-lg border border-slate-200 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium">
                        {bankName(event.args.sender)} · nonce{" "}
                        {event.args.nonce.toString()}
                      </span>
                      <Badge tone={event.args.success ? "green" : "amber"}>
                        {event.args.success ? "Executed" : "Reverted"}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Gas payer: {same(event.args.paymaster, d.paymaster) ? "Platform paymaster" : "Bank prefund (earlier operation)"}</p>
                    <div className="mt-2">
                      <Explorer tx address={event.transactionHash}>
                        View ERC-4337 bundle
                      </Explorer>
                    </div>
                  </div>
                ))}
                {data.operations.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No user-operation receipts found yet.
                  </p>
                )}
              </div>
              <p className="mt-4 text-xs leading-5 text-slate-400">
                The platform relayer submits signed bank operations. The
                paymaster pays execution from the platform sponsor deposit; bank
                wallets do not need ETH for these actions.
              </p>
            </Card>
          </div>
        )}
      </section>
    </div>
  );
}
