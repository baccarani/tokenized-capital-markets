import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { network } from "hardhat";
import { decodeEventLog, encodeFunctionData, getContract, parseEther, zeroAddress, type Address, type Hex } from "viem";
import { trex } from "./bonds/suite.js";

// Explicit one-time migration: preserve the issued series and reuse its bank
// accounts, cash and eligibility registries. Never mint or open an order here.
const manifestPath = new URL("../frontend/lib/bonds/deployment.json", import.meta.url);
const recordPath = new URL("../deployments/bonds-sepolia.json", import.meta.url);
const progressPath = new URL("../deployments/bonds-manual-issuance-setup.json", import.meta.url);
const current = JSON.parse(readFileSync(recordPath, "utf8"));
if (current.issuanceMode === "manual") {
  console.log("Manual-issuance series already configured; no replacement deployed.");
  process.exit(0);
}
const progress = existsSync(progressPath)
  ? JSON.parse(readFileSync(progressPath, "utf8"))
  : { previous: current };
const previous = progress.previous;
if (previous.market !== current.market) throw new Error("Deployment changed during setup");
const { viem } = await network.create();
const client = await viem.getPublicClient();
const [operator] = await viem.getWalletClients();
if (await client.getChainId() !== 11155111 || previous.chainId !== 11155111)
  throw new Error("Sepolia only");
if (operator.account.address.toLowerCase() !== previous.operator.toLowerCase())
  throw new Error("Use the existing issuer operator");
if (await client.getBalance({ address: operator.account.address }) < parseEther("0.05"))
  throw new Error("Insufficient testnet setup balance");
const saveProgress = () => writeFileSync(progressPath, `${JSON.stringify(progress, null, 2)}\n`);
saveProgress();
const archive = new URL(`../deployments/bonds-sepolia-issued-${previous.market}.json`, import.meta.url);
if (!existsSync(archive)) writeFileSync(archive, `${JSON.stringify(previous, null, 2)}\n`);
const confirm = async (hash: Hex) => {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Manual issuance setup reverted");
  return receipt;
};
const factory = await viem.getContractAt("BondArtifactFactory", previous.factory);
const initialized = async (name: string, key: string, args: readonly unknown[] = []) => {
  if (!progress[key]) {
    const artifact = trex[name];
    const receipt = await confirm(await factory.write.deploy([
      artifact.bytecode,
      encodeFunctionData({ abi: artifact.abi, functionName: "init", args }),
    ]));
    const event = receipt.logs.map((log) => {
      try { return decodeEventLog({ abi: factory.abi, ...log }); } catch { return undefined; }
    }).find((log) => log?.eventName === "ArtifactDeployed");
    if (event?.eventName !== "ArtifactDeployed") throw new Error("Missing artifact deployment");
    progress[key] = event.args.deployed;
    saveProgress();
    console.log(`Prepared ${name}: ${progress[key]}`);
  }
  return getContract({ address: progress[key] as Address, abi: trex[name].abi, client: { public: client, wallet: operator } });
};
const compliance = await initialized("ModularCompliance", "compliance");
const token = await initialized("Token", "token", [
  previous.registry, compliance.address, "Canadian Tokenized Bond", "CABOND", 0, zeroAddress,
]);
if (!progress.market) {
  const market = await viem.deployContract("BondMarket", [token.address, previous.cash, previous.bankA, previous.bankB, previous.operator]);
  progress.market = market.address;
  progress.deployBlock = (await client.getBlockNumber()).toString();
  saveProgress();
  console.log(`Prepared unissued market: ${market.address}`);
}
const market = await viem.getContractAt("BondMarket", progress.market);
const registry = getContract({ address: previous.registry as Address, abi: trex.IdentityRegistry.abi, client: { public: client, wallet: operator } });
if (!(await registry.read.contains([market.address])))
  await confirm(await registry.write.registerIdentity([market.address, previous.escrowIdentity, 124]));
if (!(await registry.read.isVerified([market.address]))) throw new Error("Escrow eligibility is invalid");
if (!(await token.read.isAgent([market.address]))) await confirm(await token.write.addAgent([market.address]));
if (await token.read.paused()) {
  if (!(await token.read.isAgent([operator.account.address]))) await confirm(await token.write.addAgent([operator.account.address]));
  await confirm(await token.write.unpause());
}
if (await token.read.isAgent([operator.account.address])) await confirm(await token.write.removeAgent([operator.account.address]));
for (const account of [previous.bankA, previous.bankB]) {
  const bank = await viem.getContractAt("BankBondAccount", account);
  for (const target of [token.address, market.address])
    if (!(await bank.read.allowedTargets([target]))) await confirm(await bank.write.setTargetAllowed([target, true]));
}
if (!progress.paymaster) {
  const paymaster = await viem.deployContract("BondPaymaster", [previous.entryPoint, previous.bankA, previous.bankB, token.address, previous.cash, market.address]);
  progress.paymaster = paymaster.address;
  saveProgress();
  console.log(`Prepared issuance sponsor: ${paymaster.address}`);
}
const paymaster = await viem.getContractAt("BondPaymaster", progress.paymaster);
const deposit = await paymaster.read.getDeposit();
if (deposit < parseEther("0.04")) await confirm(await paymaster.write.deposit([], { value: parseEther("0.04") - deposit }));
if (!progress.staked) {
  await confirm(await paymaster.write.addStake([86400], { value: parseEther("0.005") }));
  progress.staked = true;
  saveProgress();
}
if (await market.read.issuedAt() !== 0n || await token.read.totalSupply() !== 0n || await market.read.orderCount() !== 0n)
  throw new Error("The replacement series must remain unissued");
const manifest = {
  ...previous,
  token: token.address,
  compliance: compliance.address,
  market: market.address,
  paymaster: paymaster.address,
  deployBlock: progress.deployBlock,
  issuedAt: "0",
  issuanceMode: "manual",
  previousMarket: previous.market,
  initialUserOperationTx: null,
  sponsoredProofTx: null,
  sponsoredProofCost: null,
};
const json = `${JSON.stringify(manifest, null, 2)}\n`;
writeFileSync(recordPath, json);
writeFileSync(manifestPath, json);
console.log("Ready for Bank A to issue in the app: zero supply, no offers. Previous issuance archived.");
