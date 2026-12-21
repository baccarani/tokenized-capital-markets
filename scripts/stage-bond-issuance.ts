import { readFileSync, writeFileSync } from "node:fs";
import { network } from "hardhat";
import { getContract, type Hex } from "viem";
import {
  contractCall,
  entryPointArtifact,
  executeBank,
  trex,
} from "./bonds/suite.js";

const file = new URL("../frontend/lib/bonds/deployment.json", import.meta.url);
const record = new URL("../deployments/bonds-sepolia.json", import.meta.url);
const d = JSON.parse(readFileSync(file, "utf8"));
if (d.issuanceMode === "manual")
  throw new Error("This series requires Bank A to issue and offer bonds explicitly in the app.");
const { viem } = await network.create();
const client = await viem.getPublicClient();
if ((await client.getChainId()) !== 11155111 || d.chainId !== 11155111)
  throw new Error("Sepolia only");
const [operator] = await viem.getWalletClients();
const bankA = await viem.getContractAt("BankBondAccount", d.bankA);
const market = await viem.getContractAt("BondMarket", d.market);
const entryPoint = getContract({
  address: d.entryPoint,
  abi: entryPointArtifact.abi,
  client: { public: client, wallet: operator },
});
const token = getContract({
  address: d.token,
  abi: trex.Token.abi,
  client: { public: client, wallet: operator },
});
const confirm = async (hash: Hex) => {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Staging reverted");
  return receipt;
};
if ((await market.read.orderCount()) !== 0n)
  throw new Error(
    "An order already exists; do not stage another primary issue",
  );
const expiry = (await client.getBlock()).timestamp + 30n * 86400n;
const receipt = await executeBank(
  { client, operator, confirm, entryPoint, bankA },
  d.bankA,
  [
    contractCall(token, "approve", [d.market, 10_000n]),
    contractCall(market, "openOrder", [d.bankB, 10_000n, 100_000n, expiry]),
  ],
);
d.initialUserOperationTx = receipt.transactionHash;
const json = `${JSON.stringify(d, null, 2)}\n`;
writeFileSync(file, json);
writeFileSync(record, json);
console.log(`Primary order staged via ERC-4337: ${receipt.transactionHash}`);
