// Current-series dependencies, including reused contracts. Wallets are excluded.
export const bondContractSections = [
  {
    label: "Bond ownership & investor eligibility",
    description: "The bond register and its supporting checks keep transfers within the issuer’s eligible investor group.",
    contracts: [
      { key: "token", label: "Bond ownership register", standard: "ERC-3643 / ERC-20", scope: "This bond", description: "Represents Canadian Bank A’s bonds and records each holder’s position. Transfers are limited to eligible investors." },
      { key: "compliance", label: "Bond transfer policy", standard: "ERC-3643 component", scope: "This bond", description: "Applies this bond’s transfer conditions before a trade can proceed." },
      { key: "registry", label: "Investor eligibility register", standard: "ERC-3643 component", scope: "Shared", description: "Checks that a recipient has the credentials required to hold the bond." },
      { key: "identityStorage", label: "Registered investor records", standard: "ERC-3643 component", scope: "Shared", description: "Connects each registered wallet to its identity and recorded country." },
      { key: "claimTopics", label: "Required investor credentials", standard: "ERC-3643 component", scope: "Shared", description: "Specifies which verification claims an investor must hold for this bond." },
      { key: "trustedIssuers", label: "Accepted credential issuers", standard: "ERC-3643 component", scope: "Shared", description: "Identifies the verifiers whose eligibility attestations the issuer accepts." },
    ],
  },
  {
    label: "Bank instructions & transaction fees",
    description: "Each bank authorizes actions through its own account. The platform pays approved network fees; ERC-7821 groups related calls within each account.",
    contracts: [
      { key: "bankA", label: "Canadian Bank A account", standard: "ERC-4337 + ERC-7821", scope: "Shared", description: "Holds Bank A’s positions and executes its signed issuance, trading and servicing instructions." },
      { key: "bankB", label: "Canadian Bank B account", standard: "ERC-4337 + ERC-7821", scope: "Shared", description: "Holds Bank B’s positions and executes its signed purchases, trades and redemption instructions." },
      { key: "entryPoint", label: "Bank instruction processing", standard: "ERC-4337 · EntryPoint v0.8", scope: "Shared", description: "Validates signed bank operations and coordinates their execution and network-fee accounting." },
      { key: "paymaster", label: "Transaction fee sponsor", standard: "ERC-4337 · Paymaster", scope: "This bond", description: "Pays network fees for approved bond actions, so bank operators can authorize transactions without holding ETH." },
    ],
  },
  {
    label: "Participant credentials & verification",
    description: "Sample eligibility credentials let both banks and the settlement escrow receive bonds in this demo.",
    contracts: [
      { key: "bankAIdentity", label: "Canadian Bank A credentials", standard: "ONCHAINID · ERC-734/735", scope: "Shared", description: "Stores Bank A’s demo eligibility credentials so it can receive regulated bonds." },
      { key: "bankBIdentity", label: "Canadian Bank B credentials", standard: "ONCHAINID · ERC-734/735", scope: "Shared", description: "Stores Bank B’s demo eligibility credentials so it can receive regulated bonds." },
      { key: "escrowIdentity", label: "Settlement escrow credentials", standard: "ONCHAINID · ERC-734/735", scope: "Shared", description: "Allows the settlement contract to hold bonds while a sale or collateral transaction is pending." },
      { key: "claimIssuer", label: "Eligibility credential verifier", standard: "ONCHAINID · ERC-734/735 extension", scope: "Shared", description: "Checks and revokes the synthetic eligibility credentials accepted by this demo." },
    ],
  },
  {
    label: "Cash settlement, servicing & setup",
    description: "Supports the cash leg of a trade, coupon payments and maturity repayment. The deployment helper is used to establish the issue.",
    contracts: [
      { key: "cash", label: "Digital settlement cash", standard: "ERC-20", scope: "Shared", description: "Represents the digital cash Canadian Bank B uses to pay for the bonds. This demo uses a separate dCAD token." },
      { key: "market", label: "Settlement & bond servicing", standard: "Custom contract", scope: "This bond", description: "Exchanges bonds and cash together, so both sides settle or neither does. Also manages coupon payments and repayment at maturity." },
      { key: "factory", label: "Bond deployment helper", standard: "Custom helper", scope: "Setup only", description: "Deploys the bond token and supporting eligibility contracts before issuance." },
    ],
  },
] as const;
