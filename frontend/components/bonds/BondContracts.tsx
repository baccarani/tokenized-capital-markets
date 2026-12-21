"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Card } from "@/components/ui";
import { deployedBondContracts } from "@/lib/bonds/config";
import { bondLifecycleSteps, contractMapNodes, type ContractMapId } from "@/lib/bonds/contract-map";

type Contract = (typeof deployedBondContracts)[number]["contracts"][number];
const positions: Partial<Record<ContractMapId, CSSProperties>> = {
  accounts: { left: "36%", top: 0, width: "28%", height: 110 },
  bond: { left: 0, top: 160, width: "28%", height: 130 },
  settlement: { left: "36%", top: 160, width: "28%", height: 130 },
  cash: { left: "72%", top: 160, width: "28%", height: 130 },
};
const connections: { from: ContractMapId; to: ContractMapId; path: string; label: string; x: number; y: number }[] = [
  { from: "accounts", to: "settlement", path: "M500 110 V160", label: "Instructions", x: 515, y: 139 },
  { from: "settlement", to: "bond", path: "M360 225 H280", label: "Bonds", x: 299, y: 212 },
  { from: "settlement", to: "cash", path: "M640 225 H720", label: "Cash", x: 660, y: 212 },
  { from: "bond", to: "eligibility", path: "M140 290 V340", label: "Checks", x: 153, y: 321 },
];
const internalLinks: Partial<Record<ContractMapId, string[]>> = {
  accounts: [
    "Bank operator signs → EntryPoint validates → bank account executes",
    "Paymaster → covers approved fees through EntryPoint",
  ],
  eligibility: [
    "Bond token → transfer policy + eligibility registry",
    "Registry → investor records + required claims + accepted verifiers",
    "Investor records → bank / escrow identities → credential validation",
  ],
  setup: ["Factory → bond token + supporting eligibility contracts"],
};

function ExplorerLink({ contract, name = false }: { contract: Contract; name?: boolean }) {
  return (
    <a
      href={`https://sepolia.etherscan.io/address/${contract.address}`}
      target="_blank"
      rel="noreferrer"
      title={contract.address}
      aria-label={`${contract.label}, ${contract.standard}: ${contract.address} on Sepolia Etherscan (opens in a new tab)`}
      className="rounded text-xs text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500"
    >
      {name && <span className="mr-2">{contract.label}</span>}
      <span className="whitespace-nowrap font-mono">{contract.address.slice(0, 6)}…{contract.address.slice(-4)} ↗</span>
    </a>
  );
}

export function BondContracts({ children }: { children?: ReactNode }) {
  const [active, setActive] = useState<ContractMapId>("bond");
  const [flowStep, setFlowStep] = useState<number | null>(0);
  const [showAddresses, setShowAddresses] = useState(false);
  const [filter, setFilter] = useState<ContractMapId | "all">("all");
  const instanceId = useId();
  const inspectorId = `${instanceId}-inspector`;
  const inventoryId = `${instanceId}-inventory`;
  const contracts = deployedBondContracts.flatMap((section) => section.contracts);
  const nodes = contractMapNodes.map((node) => ({
    ...node,
    contracts: contracts.filter((contract) => node.keys.some((key) => key === contract.key)),
  }));
  const selected = nodes.find((node) => node.id === active)!;
  const currentStep = flowStep === null ? undefined : bondLifecycleSteps[flowStep];
  const selectedIds = new Set<ContractMapId>(currentStep ? currentStep.groups : [active, ...selected.related]);
  const inventory = nodes
    .filter((node) => filter === "all" || node.id === filter)
    .flatMap((node) => node.contracts.map((contract) => ({ contract, group: node.title })));
  if (contracts.length === 0) return null;

  function select(id: ContractMapId) {
    setActive(id);
    setFlowStep(null);
    if (showAddresses && filter !== "all") setFilter(id);
  }
  function selectFlowStep(index: number) {
    setFlowStep(index);
    setActive(bondLifecycleSteps[index].focus);
    setShowAddresses(false);
  }
  function viewGroupAddresses() {
    setFilter(active);
    setShowAddresses(true);
  }
  function nodeButton(node: (typeof nodes)[number], desktop = false) {
    const selectedNode = active === node.id;
    return (
      <button
        key={node.id}
        type="button"
        aria-pressed={selectedNode}
        aria-controls={inspectorId}
        aria-label={`${node.title}, ${node.contracts.length} ${node.contracts.length === 1 ? "contract" : "contracts"}`}
        onClick={() => select(node.id)}
        style={desktop ? positions[node.id] : undefined}
        className={`${desktop ? "absolute" : "w-full"} rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${selectedNode ? "border-blue-500 bg-blue-50 shadow-sm ring-1 ring-blue-500" : selectedIds.has(node.id) ? "border-blue-200 bg-white hover:border-blue-400" : "border-slate-200 bg-white hover:border-slate-400"}`}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900">{node.title}</span>
          <span aria-hidden="true" title={`${node.contracts.length} contracts in this group`} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{node.contracts.length}</span>
        </span>
        <span className="mt-1 block text-[10px] font-medium text-slate-500">{node.standard}</span>
        <span className="mt-1.5 block text-xs leading-5 text-slate-600">{node.summary}</span>
      </button>
    );
  }

  const inspector = (
    <div id={inspectorId} role="region" aria-label="Selected contract group" aria-live="polite" className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-semibold text-slate-900">{selected.title}</p>
      <p className="mt-1.5 text-xs leading-5 text-slate-600">{selected.explanation}</p>
      {internalLinks[active] && (
        <ul className="mt-2 space-y-1 border-l-2 border-blue-200 pl-3 text-[11px] leading-5 text-slate-600">
          {internalLinks[active]!.map((link) => <li key={link}>{link}</li>)}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
        <span>Connects to</span>
        {selected.related.map((id) => (
          <button key={id} type="button" onClick={() => select(id)} className="rounded text-blue-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500">
            {nodes.find((node) => node.id === id)!.title}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {selected.contracts.length === 1 && <ExplorerLink contract={selected.contracts[0]} />}
        <button type="button" onClick={viewGroupAddresses} aria-expanded={showAddresses && filter === active} aria-controls={inventoryId} className="rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500">
          View {selected.contracts.length} {selected.contracts.length === 1 ? "contract" : "contracts"} ↓
        </button>
      </div>
    </div>
  );

  return (
    <Card title="Bond lifecycle & contract map" subtitle="Start at step 1. Follow the numbered workflow, then select a group to explore its contracts.">
      <div className="mb-6 border-b border-slate-100 pb-5">
        <ol aria-label="Bond lifecycle sequence" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {bondLifecycleSteps.map((step, index) => (
            <li key={step.title}>
              <button
                type="button"
                aria-label={`Step ${index + 1}: ${step.title}`}
                aria-current={flowStep === index ? "step" : undefined}
                onClick={() => selectFlowStep(index)}
                className={`flex h-full w-full items-center gap-2 rounded-lg border p-3 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${flowStep === index ? "border-blue-300 bg-blue-50 text-blue-900" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"}`}
              >
                <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${flowStep === index ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{index + 1}</span>
                {step.title}
              </button>
            </li>
          ))}
        </ol>
        {currentStep && flowStep !== null ? (
          <div className="mt-4" role="region" aria-label="Current lifecycle step" aria-live="polite">
            <p className="text-sm font-semibold text-slate-900">Step {flowStep + 1} · {currentStep.title}</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">{currentStep.explanation}</p>
            <p className="mt-2 text-[11px] leading-5 text-blue-700">
              Contract groups: {currentStep.groups.map((id) => nodes.find((node) => node.id === id)!.title).join(" → ")}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] leading-5 text-slate-500">Steps 2–3 complete in one purchase transaction.</p>
              <div className="flex gap-3 text-xs font-medium text-blue-700">
                <button type="button" disabled={flowStep === 0} onClick={() => selectFlowStep((flowStep ?? 0) - 1)} className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:text-slate-400 disabled:no-underline">← Previous</button>
                <button type="button" disabled={flowStep === bondLifecycleSteps.length - 1} onClick={() => selectFlowStep((flowStep ?? 0) + 1)} className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:text-slate-400 disabled:no-underline">Next step →</button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => selectFlowStep(0)} className="mt-3 rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500">Return to step 1: bond issuance →</button>
        )}
      </div>
      <div role="group" aria-label="Bond contract relationship map">
        <div className="relative hidden h-[290px] lg:block">
          <svg className="pointer-events-none absolute inset-0 h-[450px] w-full" viewBox="0 0 1000 450" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <marker id={`${instanceId}-arrow`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#94a3b8" /></marker>
              <marker id={`${instanceId}-active-arrow`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#2563eb" /></marker>
            </defs>
            {connections.map((edge) => {
              const highlighted = currentStep
                ? currentStep.groups.some((id) => id === edge.from) && currentStep.groups.some((id) => id === edge.to)
                : active === edge.from || active === edge.to;
              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <path d={edge.path} fill="none" stroke={highlighted ? "#2563eb" : "#94a3b8"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" markerEnd={`url(#${instanceId}-${highlighted ? "active-arrow" : "arrow"})`} />
                  <text x={edge.x} y={edge.y} fill="#64748b" fontSize="11">{edge.label}</text>
                </g>
              );
            })}
          </svg>
          {nodes.filter((node) => node.id !== "setup" && node.id !== "eligibility").map((node) => nodeButton(node, true))}
        </div>
        <div className="space-y-4 lg:hidden">
          <div className="grid gap-3 sm:grid-cols-2">
            {nodes.filter((node) => node.id !== "setup").map((node) => nodeButton(node))}
          </div>
        </div>
        <div className="mt-4 lg:mt-[50px] lg:grid lg:grid-cols-[28%_minmax(0,1fr)] lg:items-start lg:gap-x-[8%]">
          <div className="hidden lg:block">{nodeButton(nodes.find((node) => node.id === "eligibility")!)}</div>
          {inspector}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>{contracts.length} contracts total · Sepolia</span>
          <span>Map badges show contracts per group.</span>
          <button type="button" aria-pressed={active === "setup"} aria-controls={inspectorId} onClick={() => select("setup")} className="rounded text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-500">
            Deployment helper · 1 · setup only
          </button>
        </div>
        <button
          type="button"
          aria-expanded={showAddresses && filter === "all"}
          aria-controls={inventoryId}
          onClick={() => { setFilter("all"); setShowAddresses(!(showAddresses && filter === "all")); }}
          className="rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {showAddresses && filter === "all" ? "Hide contract addresses ↑" : `View all ${contracts.length} addresses ↓`}
        </button>
      </div>
      {showAddresses && (
        <div id={inventoryId} role="region" aria-label="Deployed contract addresses" className="mt-5 border-t border-slate-100 pt-5">
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">{filter === "all" ? "All deployed contracts" : `${nodes.find((node) => node.id === filter)!.title} contracts`}</p>
            <button type="button" onClick={() => setShowAddresses(false)} className="rounded text-xs text-slate-500 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-500">Close addresses</button>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {inventory.map(({ contract, group }) => (
              <li key={contract.key} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-start justify-between gap-2"><span className="text-xs font-medium">{contract.label}</span><ExplorerLink contract={contract} /></div>
                <p className="mt-1 text-[10px] font-medium text-slate-500">{contract.standard} · {contract.scope}</p>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">{contract.description}</p>
                <p className="mt-2 text-[10px] text-blue-700">{group}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {children}
    </Card>
  );
}
