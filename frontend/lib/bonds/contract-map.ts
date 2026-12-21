// Business-level relationships, not an exhaustive trace of every contract call.
export const contractMapNodes = [
  {
    id: "accounts",
    title: "Bank instructions",
    standard: "ERC-4337 · ERC-7821",
    summary: "Both banks authorize. The platform pays gas.",
    explanation: "Canadian Bank A and Canadian Bank B use separate smart accounts. EntryPoint validates their signed operations, the accounts execute grouped calls, and the paymaster covers approved network fees.",
    keys: ["bankA", "bankB", "entryPoint", "paymaster"],
    related: ["settlement"],
  },
  {
    id: "bond",
    title: "Bond ownership",
    standard: "ERC-3643",
    summary: "Records each holder’s bond position.",
    explanation: "The bond token records holdings. Settlement updates these balances, while the token checks investor credentials and transfer rules before moving bonds.",
    keys: ["token"],
    related: ["settlement", "eligibility"],
  },
  {
    id: "settlement",
    title: "Settlement & servicing",
    standard: "Custom contract",
    summary: "Bonds and cash exchange together.",
    explanation: "Acts on bank instructions to exchange escrowed bonds for cash in one transaction: both legs succeed or neither does. It also manages repo financing, coupons and principal repayment.",
    keys: ["market"],
    related: ["accounts", "bond", "cash"],
  },
  {
    id: "cash",
    title: "Digital cash",
    standard: "ERC-20",
    summary: "Funds purchases and bond payments.",
    explanation: "The cash token supplies the payment leg of a trade and the funds for coupons and maturity repayment. This Sepolia demo uses dCAD, separate from the bond token.",
    keys: ["cash"],
    related: ["settlement"],
  },
  {
    id: "eligibility",
    title: "Investor eligibility",
    standard: "ERC-3643 · ONCHAINID",
    summary: "Checks who may receive the bonds.",
    explanation: "The bond token checks transfer policy and investor eligibility. The eligibility registry consults identity records, required claims and trusted verifiers; the demo uses sample credentials for both banks and escrow.",
    keys: ["compliance", "registry", "identityStorage", "claimTopics", "trustedIssuers", "bankAIdentity", "bankBIdentity", "escrowIdentity", "claimIssuer"],
    related: ["bond"],
  },
  {
    id: "setup",
    title: "Deployment helper",
    standard: "Setup only",
    summary: "Creates and initializes contracts before issuance.",
    explanation: "The factory deploys and initializes the token and eligibility components before trading begins. It supports setup and is not part of trade settlement.",
    keys: ["factory"],
    related: ["bond", "eligibility"],
  },
] as const;

export type ContractMapId = (typeof contractMapNodes)[number]["id"];

// Number business events, keeping acceptance and its atomic settlement adjacent.
// The same contract groups participate in several events.
export const bondLifecycleSteps = [
  {
    title: "Bank A issues",
    explanation: "Start here: Canadian Bank A signs once to issue the bonds and place them in settlement escrow as an offer to Canadian Bank B. Eligibility is checked as bonds are minted and moved; no purchase payment moves yet.",
    focus: "bond",
    groups: ["accounts", "settlement", "bond", "eligibility"],
  },
  {
    title: "Bank B accepts",
    explanation: "Canadian Bank B reviews the offer and signs once to authorize its cash payment and accept the purchase. Its bank account sends the approval and settlement instruction together; step 3 completes within this same transaction.",
    focus: "accounts",
    groups: ["accounts", "cash", "settlement"],
  },
  {
    title: "Bonds & cash settle",
    explanation: "As part of Bank B’s acceptance, settlement pays Canadian Bank A and delivers the escrowed bonds to Canadian Bank B. The token checks the recipient’s eligibility. Both legs succeed together or the whole purchase reverts.",
    focus: "settlement",
    groups: ["accounts", "settlement", "cash", "bond", "eligibility"],
  },
  {
    title: "Coupons & repayment",
    explanation: "Later, the issuer triggers annual coupon payments when due. After maturity and all five coupon payments, holders redeem their bonds for principal through their bank account. These are later servicing actions, not part of the initial purchase.",
    focus: "settlement",
    groups: ["settlement", "cash", "bond", "accounts"],
  },
] as const satisfies readonly {
  title: string;
  explanation: string;
  focus: ContractMapId;
  groups: readonly ContractMapId[];
}[];
