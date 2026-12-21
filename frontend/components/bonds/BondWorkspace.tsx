"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import {
  encodeFunctionData,
  formatEther,
  formatUnits,
  type Address,
} from "viem";
import { ConnectButton } from "@/components/ConnectButton";
import { Badge, Button, Card } from "@/components/ui";
import { bondCashAbi, bondMarketAbi, bondTokenAbi } from "@/lib/bonds/abi";
import { bondDeployment } from "@/lib/bonds/config";
import { useBondDashboard, useBondRelayerStatus } from "@/lib/bonds/hooks";
import { useBondOperation } from "@/lib/bonds/actions";
import { BondTools } from "./BondTools";
import { BondContracts } from "./BondContracts";

const money = (value: bigint) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(Number(formatUnits(value, 2)));
const date = (value: bigint) =>
  value === 0n
    ? "All paid"
    : new Date(Number(value) * 1000).toLocaleDateString("en-CA", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
const same = (a?: string, b?: string) =>
  Boolean(a && b && a.toLowerCase() === b.toLowerCase());
type View = "overview" | "trading" | "repo" | "servicing" | "contracts";
const titles = {
  overview: "Overview",
  trading: "Trade bonds",
  repo: "Use bonds as collateral",
  servicing: "Manage the bond",
  contracts: "Technical details",
} as const;

function AddressLink({ address }: { address: Address }) {
  return (
    <a
      href={`https://sepolia.etherscan.io/address/${address}`}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-xs text-blue-600 hover:underline"
    >
      {address.slice(0, 6)}…{address.slice(-4)} ↗
    </a>
  );
}

export function BondWorkspace() {
  const { address, chainId, isConnected } = useAccount();
  const query = useBondDashboard();
  const health = useBondRelayerStatus();
  const op = useBondOperation();
  const [view, setView] = useState<View>("overview");
  const [reviewing, setReviewing] = useState(false);
  const d = bondDeployment;
  const data = query.data;
  const connected = isConnected && chainId === 11155111;
  const sponsorReady = Boolean(
    health.data?.available &&
      data?.sponsor?.enabled &&
      data.sponsor.deposit > 0n &&
      data.sponsor.relayerBalance > 0n,
  );
  const primary = data?.initialOrder;
  const issued = Boolean(data && data.issuedAt > 0n);
  const ownsIssuer = connected && same(address, data?.ownerA);
  const canIssue = Boolean(
    data &&
      !issued &&
      data.supply === 0n &&
      ownsIssuer &&
      sponsorReady &&
      data.verifiedA &&
      data.verifiedB &&
      data.verifiedEscrow &&
      !data.paused,
  );
  const primaryOpen = primary?.[5] === 0;
  const primarySettled = primary?.[5] === 1;
  const primaryExpired = Boolean(
    data && primary && data.timestamp > primary[4],
  );
  const ownsBuyer =
    connected &&
    same(address, same(primary?.[1], d?.bankA) ? data?.ownerA : data?.ownerB);
  const buyerCash = same(primary?.[1], d?.bankA) ? data?.cashA : data?.cashB;
  const canAccept = Boolean(
    primaryOpen &&
      !primaryExpired &&
      primary &&
      ownsBuyer &&
      sponsorReady &&
      data?.verifiedA &&
      data.verifiedB &&
      !data.paused &&
      (buyerCash ?? 0n) >= primary[3],
  );
  const operator =
    same(address, data?.ownerA) ||
    same(address, data?.ownerB) ||
    same(address, d?.operator);

  async function issueBonds() {
    if (!d || !data || !canIssue) return;
    await op.send(
      d.bankA,
      [
        {
          target: d.market,
          value: 0n,
          data: encodeFunctionData({ abi: bondMarketAbi, functionName: "issue" }),
        },
        {
          target: d.token,
          value: 0n,
          data: encodeFunctionData({
            abi: bondTokenAbi,
            functionName: "approve",
            args: [d.market, 10_000n],
          }),
        },
        {
          target: d.market,
          value: 0n,
          data: encodeFunctionData({
            abi: bondMarketAbi,
            functionName: "openOrder",
            args: [d.bankB, 10_000n, data.faceValue, data.timestamp + 30n * 86400n],
          }),
        },
      ],
      "Issue bonds as Bank A",
    );
    setReviewing(false);
  }

  async function acceptOffer() {
    if (!d || !primary || !canAccept) return;
    await op.send(
      primary[1],
      [
        {
          target: d.cash,
          value: 0n,
          data: encodeFunctionData({
            abi: bondCashAbi,
            functionName: "approve",
            args: [d.market, primary[3]],
          }),
        },
        {
          target: d.market,
          value: 0n,
          data: encodeFunctionData({
            abi: bondMarketAbi,
            functionName: "settleOrder",
            args: [0n],
          }),
        },
      ],
      "Accept bond offer",
    );
    setReviewing(false);
  }

  return (
    <div>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              Tokenized Bonds
            </h1>
            <p className="text-xs text-slate-500">
              Canadian Bank A ↔ Canadian Bank B
            </p>
          </div>
          <ConnectButton role={operator ? "operator" : "none"} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-blue-500" />
            Sepolia demo · Besu / CCIP connection pending
          </p>
          <button
            disabled={query.isFetching}
            onClick={() => {
              void query.refetch();
              void health.refetch();
            }}
            className="text-xs text-slate-500 hover:text-blue-600 disabled:opacity-50"
          >
            {query.isFetching ? "Updating…" : "Refresh"}
          </button>
        </div>
        {!d && (
          <Card title="Bond deployment is not configured">
            <p className="text-sm text-slate-500">
              The workspace will become available when its deployed addresses
              are configured.
            </p>
          </Card>
        )}
        {query.isError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            Live bond data could not be loaded.{" "}
            <button className="underline" onClick={() => void query.refetch()}>
              Try again
            </button>
            <details className="mt-2 text-xs">
              <summary>Error details</summary>
              <p className="mt-2 break-words">
                {("shortMessage" in query.error
                  ? String(query.error.shortMessage)
                  : query.error.message
                ).slice(0, 400)}
              </p>
            </details>
          </div>
        )}
        {d && !data && !query.isError && (
          <p
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-7 text-sm text-slate-500"
          >
            Loading the bond and its current settlement status…
          </p>
        )}
        {d && data && (
          <>
            {view !== "overview" && (
              <div>
                <button
                  onClick={() => setView("overview")}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  ← Back to overview
                </button>
                <h2 className="mt-3 text-xl font-semibold tracking-tight">
                  {titles[view]}
                </h2>
              </div>
            )}
            {view === "overview" && (
              <>
                  <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
                    <h2 className="text-2xl font-semibold tracking-tight">
                      Canadian bond
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                      Canadian Bank A offers bonds. Canadian Bank B pays in
                      digital cash. The bonds and payment exchange together.
                    </p>
                    <dl className="mt-6 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-3">
                      {[
                        [issued ? "Bond issue" : "Planned bond issue", "$10 million"],
                        ["Annual coupon", `${Number(data.couponBps) / 100}%`],
                        ["Maturity", issued ? date(data.maturity) : "5 years from issuance"],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-xs text-slate-500">{label}</dt>
                          <dd className="mt-1 text-xl font-semibold tracking-tight">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                <section
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7"
                  aria-label="Primary bond exchange"
                >
                  <ol className="mb-7 grid gap-4 sm:grid-cols-3">
                    {[
                      "Bank A issues bonds",
                      "Bank B accepts the offer",
                      "Bonds and cash settle",
                    ].map((label, index) => {
                      const complete = (index === 0 && issued) || primarySettled;
                      const current =
                        (index === 0 && !issued) ||
                        (index === 1 && primaryOpen && !primaryExpired);
                      return (
                        <li key={label} className="flex items-center gap-3">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${complete ? "bg-emerald-100 text-emerald-700" : current ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"}`}
                            aria-label={
                              complete
                                ? "Complete"
                                : current
                                  ? "Current step"
                                  : "Upcoming"
                            }
                          >
                            {complete ? "✓" : index + 1}
                          </span>
                          <span
                            className={`text-xs font-medium ${current ? "text-blue-700" : complete ? "text-slate-700" : "text-slate-400"}`}
                          >
                            {label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <h3 className="text-lg font-semibold">
                    {!issued
                      ? "Start: Bank A issues the bonds"
                      : primarySettled
                      ? "The primary exchange is complete"
                      : primaryOpen && !primaryExpired
                        ? "Next: Bank B accepts the offer"
                        : primaryExpired && primaryOpen
                          ? "The primary offer has expired"
                          : "Create a bond offer"}
                  </h3>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                    {!issued
                      ? "No bonds have been issued yet. Bank A must authorize the issue before Bank B can accept the offer."
                      : primarySettled
                      ? "The original bond sale settled successfully. You can now make another trade, use bonds as collateral, or review servicing."
                      : primaryOpen && primary
                        ? `${primary[2].toLocaleString("en-CA")} bonds are held in escrow. Bank B pays ${money(primary[3])} and receives the bonds in the same settlement transaction.`
                        : "The bonds are issued. Use the trading tool to offer available bonds to the other bank."}
                  </p>
                  {!issued && (
                    <div className="mt-5">
                      {!reviewing ? (
                        <Button disabled={!canIssue || op.pending} onClick={() => setReviewing(true)}>
                          Issue bonds as Bank A
                        </Button>
                      ) : (
                        <div className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                          <p className="text-sm font-medium text-slate-800">Review Bank A’s issuance</p>
                          <p className="mt-2 text-sm text-slate-600">
                            Create 10,000 bonds at $1,000 each and place them in escrow for Canadian Bank B. The offer lasts 30 days.
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            One wallet signature. The platform pays gas. Issuance and the offer complete together, or both revert.
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button loading={op.pending} disabled={!canIssue} onClick={() => void issueBonds()}>
                              Sign & issue bonds
                            </Button>
                            <Button variant="ghost" disabled={op.pending} onClick={() => setReviewing(false)}>Go back</Button>
                          </div>
                        </div>
                      )}
                      {!ownsIssuer && (
                        <p className="mt-3 text-xs text-slate-500">Connect Bank A’s operator wallet on Sepolia to issue the bonds.</p>
                      )}
                      {ownsIssuer && !sponsorReady && (
                        <p className="mt-3 text-xs text-amber-700">Gas sponsorship is unavailable. Check platform funding in Technical details.</p>
                      )}
                    </div>
                  )}
                  {primaryOpen && !primaryExpired && (
                    <div className="mt-5">
                      {!reviewing ? (
                        <Button
                          disabled={!canAccept || op.pending}
                          onClick={() => setReviewing(true)}
                        >
                          Accept offer as Bank B
                        </Button>
                      ) : (
                        <div className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                          <p className="text-sm font-medium text-slate-800">
                            Review Bank B’s exchange
                          </p>
                          <p className="mt-2 text-sm text-slate-600">
                            Pay {money(primary![3])} in demo cash · receive{" "}
                            {primary![2].toLocaleString("en-CA")} bonds.
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            One wallet signature. The platform pays gas. If
                            either settlement leg fails, both revert.
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button
                              loading={op.pending}
                              disabled={!canAccept}
                              onClick={() => void acceptOffer()}
                            >
                              Sign & accept offer
                            </Button>
                            <Button
                              variant="ghost"
                              disabled={op.pending}
                              onClick={() => setReviewing(false)}
                            >
                              Go back
                            </Button>
                          </div>
                        </div>
                      )}
                      {!ownsBuyer && (
                        <p className="mt-3 text-xs text-slate-500">
                          {connected
                            ? "Connect the wallet that operates Canadian Bank B to accept this offer."
                            : "Connect Bank B’s operator wallet on Sepolia to continue."}
                        </p>
                      )}
                      {ownsBuyer && !sponsorReady && (
                        <p className="mt-3 text-xs text-amber-700">
                          Gas sponsorship is unavailable. Check platform funding
                          in Technical details.
                        </p>
                      )}
                      {ownsBuyer && (buyerCash ?? 0n) < primary![3] && (
                        <p className="mt-3 text-xs text-amber-700">
                          Bank B needs enough demo cash to accept the offer.
                        </p>
                      )}
                    </div>
                  )}
                  {issued && (!primaryOpen || primaryExpired) && (
                    <Button className="mt-5" onClick={() => setView("trading")}>
                      Open trading tool
                    </Button>
                  )}
                </section>
                <BondContracts />
              </>
            )}
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${sponsorReady ? "border-emerald-100 bg-emerald-50/70" : "border-slate-200 bg-slate-50"}`}
            >
              <div>
                <p
                  className={`text-sm font-medium ${sponsorReady ? "text-emerald-800" : "text-slate-600"}`}
                >
                  {sponsorReady
                    ? "Bank actions: gas paid by the platform"
                    : health.isLoading
                      ? "Checking gas sponsorship…"
                      : "Gas sponsorship currently unavailable"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {sponsorReady
                    ? "Sign your action once. You do not need ETH in the signing wallet."
                    : "Covered actions stay unavailable until the sponsor and submitter are ready."}
                </p>
              </div>
              <details className="max-w-xl text-xs text-slate-600">
                <summary className="cursor-pointer font-medium">
                  What is a paymaster?
                </summary>
                <p className="mt-2 leading-5">
                  A paymaster is a contract that pays network fees from a shared
                  platform deposit. A separate relayer submits your signed
                  action. Sponsorship here covers approved bank actions; issuer
                  maintenance transactions still use the issuer wallet’s gas.
                </p>
              </details>
            </div>
            {op.message && (
              <div
                role="status"
                className={`rounded-lg border p-4 text-sm ${op.status === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-blue-100 bg-blue-50 text-blue-800"}`}
              >
                {op.message}
                {op.hash && (
                  <a
                    className="ml-2 text-xs underline"
                    href={`https://sepolia.etherscan.io/tx/${op.hash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View receipt ↗
                  </a>
                )}
              </div>
            )}
            {view === "overview" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      [
                        "trading",
                        "Trade bonds",
                        "Make another offer or view existing orders.",
                      ],
                      [
                        "repo",
                        "Use bonds as collateral",
                        "Borrow demo cash against a bond position.",
                      ],
                      [
                        "servicing",
                        "Manage the bond",
                        "Review coupons, maturity, and proceeds.",
                      ],
                    ] as const
                  ).map(([key, title, text]) => (
                    <button
                      key={key}
                      disabled={op.pending}
                      onClick={() => setView(key)}
                      className="rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-blue-300 hover:shadow-sm"
                    >
                      <span className="flex justify-between text-sm font-semibold">
                        {title}
                        <span className="text-slate-400" aria-hidden="true">
                          →
                        </span>
                      </span>
                      <span className="mt-2 block text-xs leading-5 text-slate-500">
                        {text}
                      </span>
                    </button>
                  ))}
                </div>
                <details className="rounded-xl border border-slate-200 bg-white p-5">
                  <summary className="cursor-pointer text-sm font-medium text-slate-700">
                    How it works{" "}
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      ERC-3643 · ERC-4337 · ERC-7821
                    </span>
                  </summary>
                  <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                    {[
                      [
                        "ERC-3643 · the bond",
                        "Checks who is eligible to hold and receive the bond.",
                      ],
                      [
                        "ERC-4337 · the account",
                        "Verifies the bank’s signed instruction and supports sponsored gas.",
                      ],
                      [
                        "ERC-7821 · grouped actions",
                        "Runs approval and settlement calls together from the bank account.",
                      ],
                      [
                        "Paymaster · the fee sponsor",
                        "Pays the network fee for approved actions from the platform deposit.",
                      ],
                    ].map(([term, explanation]) => (
                      <div key={term}>
                        <dt className="text-xs font-semibold text-slate-700">
                          {term}
                        </dt>
                        <dd className="mt-1 text-xs leading-5 text-slate-500">
                          {explanation}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </>
            ) : (
              <>
                {view === "contracts" && (
                  <>
                    <Card
                      title="Platform gas sponsorship"
                      subtitle="The sponsor pays bank execution. The server relayer submits the transaction."
                    >
                      <dl className="grid gap-4 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-slate-500">
                            Sponsor deposit
                          </dt>
                          <dd className="mt-1 font-semibold">
                            {Number(
                              formatEther(data.sponsor?.deposit ?? 0n),
                            ).toFixed(5)}{" "}
                            Sepolia ETH
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">
                            Submitter balance
                          </dt>
                          <dd className="mt-1 font-semibold">
                            {Number(
                              formatEther(data.sponsor?.relayerBalance ?? 0n),
                            ).toFixed(5)}{" "}
                            Sepolia ETH
                          </dd>
                        </div>
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-4 text-xs">
                        {d.paymaster && (
                          <span>
                            Paymaster <AddressLink address={d.paymaster} />
                          </span>
                        )}
                        {d.relayer && (
                          <span>
                            Relayer <AddressLink address={d.relayer} />
                          </span>
                        )}
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <Badge tone={sponsorReady ? "green" : "amber"}>
                          {sponsorReady
                            ? "Sponsorship available"
                            : "Unavailable"}
                        </Badge>
                        <Button
                          variant="ghost"
                          disabled={!connected || !operator || op.pending}
                          onClick={() => void op.fundSponsor()}
                        >
                          Top up sponsor · 0.01 ETH
                        </Button>
                      </div>
                      <p className="mt-3 text-xs leading-5 text-slate-500">
                        Only the two bank accounts and approved settlement
                        actions are sponsored. The sponsor caps cost per
                        operation at{" "}
                        {Number(formatEther(data.sponsor?.maxCost ?? 0n))} ETH.
                        Top-ups are operator-paid maintenance transactions.
                      </p>
                    </Card>
                    <Card title="Bank positions">
                      <div className="grid gap-5 sm:grid-cols-2">
                        {(["A", "B"] as const).map((bank) => (
                          <div key={bank}>
                            <p className="text-sm font-semibold">
                              Canadian Bank {bank}{" "}
                              <Badge
                                tone={
                                  (
                                    bank === "A"
                                      ? data.verifiedA
                                      : data.verifiedB
                                  )
                                    ? "green"
                                    : "amber"
                                }
                              >
                                {(
                                  bank === "A" ? data.verifiedA : data.verifiedB
                                )
                                  ? "Verified"
                                  : "Not eligible"}
                              </Badge>
                            </p>
                            <p className="mt-2 text-xs text-slate-500">
                              {(bank === "A"
                                ? data.bondsA
                                : data.bondsB
                              ).toLocaleString("en-CA")}{" "}
                              available bonds ·{" "}
                              {(bank === "A"
                                ? data.escrowA
                                : data.escrowB
                              ).toLocaleString("en-CA")}{" "}
                              escrowed
                            </p>
                            <p className="mt-1 text-sm">
                              {money(bank === "A" ? data.cashA : data.cashB)}{" "}
                              demo cash
                            </p>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </>
                )}
                <BondTools
                  key={view}
                  view={view}
                  sponsorshipAvailable={sponsorReady}
                />
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <details className="max-w-2xl text-xs text-slate-500">
                <summary className="cursor-pointer">Demo scope</summary>
                <p className="mt-2 leading-5">
                  Simulated cash and synthetic identity claims. Both bank
                  accounts share one test operator. Private Besu networks, CCIP
                  transport, and production custody are not configured.
                </p>
              </details>
              <button
                disabled={op.pending}
                className="text-xs font-medium text-slate-500 hover:text-blue-600"
                onClick={() =>
                  setView(view === "contracts" ? "overview" : "contracts")
                }
              >
                {view === "contracts"
                  ? "Back to overview"
                  : "Technical details →"}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
