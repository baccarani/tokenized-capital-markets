import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { network } from "hardhat";
import { parseEther } from "viem";
import { deployBondSuite } from "./bonds/suite.js";

const manifestPath = new URL(
  "../frontend/lib/bonds/deployment.json",
  import.meta.url,
);
const recordPath = new URL(
  "../deployments/bonds-sepolia.json",
  import.meta.url,
);
if (existsSync(recordPath))
  throw new Error(
    "A bond deployment record already exists. Reuse it; do not redeploy implicitly.",
  );
const context = await network.create();
const client = await context.viem.getPublicClient();
const [operator] = await context.viem.getWalletClients();
if ((await client.getChainId()) !== 11155111)
  throw new Error("This deployment script only permits Sepolia.");
if (
  (await client.getBalance({ address: operator.account.address })) <
  parseEther("0.05")
)
  throw new Error("Insufficient testnet deployment balance.");
const s = await deployBondSuite(context, { canonical: true, issue: false, log: console.log });
const issuedAt = await s.market.read.issuedAt();
const manifest = {
  status: "deployed",
  chainId: 11155111,
  network: "Sepolia",
  transport: "single-chain",
  ccip: "pending",
  privateBesu: "pending",
  operator: s.operator.account.address,
  entryPoint: s.entryPoint.address,
  entryPointVersion: "0.8",
  token: s.token.address,
  cash: s.cash.address,
  registry: s.registry.address,
  compliance: s.compliance.address,
  claimTopics: s.topics.address,
  trustedIssuers: s.issuers.address,
  identityStorage: s.storage.address,
  claimIssuer: s.claimIssuer.address,
  bankA: s.bankA.address,
  bankB: s.bankB.address,
  bankAIdentity: s.identities[0],
  bankBIdentity: s.identities[1],
  escrowIdentity: s.identities[2],
  market: s.market.address,
  factory: s.factory.address,
  deployBlock: s.deploymentBlock.toString(),
  issuedAt: issuedAt.toString(),
  issuanceMode: "manual",
  sameOperatorDemo: true,
  initialUserOperationTx: null as string | null,
};
mkdirSync(new URL("../deployments", import.meta.url), { recursive: true });
const save = () => {
  const data = `${JSON.stringify(manifest, null, 2)}\n`;
  writeFileSync(manifestPath, data);
  writeFileSync(recordPath, data);
};
save();
console.log("Ready: issue bonds explicitly from the application. No bonds minted or escrowed during setup.");
