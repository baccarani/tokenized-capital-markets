import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { network } from "hardhat";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseEther, type Hex } from "viem";

const manifest = new URL(
  "../frontend/lib/bonds/deployment.json",
  import.meta.url,
);
const record = new URL("../deployments/bonds-sepolia.json", import.meta.url);
const envFile = new URL("../frontend/.env.local", import.meta.url);
const d = JSON.parse(readFileSync(manifest, "utf8"));
const { viem } = await network.create();
const client = await viem.getPublicClient();
const [operator] = await viem.getWalletClients();
if ((await client.getChainId()) !== 11155111 || d.chainId !== 11155111)
  throw new Error("Sepolia only");
const confirm = async (hash: Hex) => {
  const r = await client.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("Sponsor setup reverted");
  return r;
};
const save = () => {
  const json = `${JSON.stringify(d, null, 2)}\n`;
  writeFileSync(manifest, json);
  writeFileSync(record, json);
};
let paymaster;
if (d.paymaster)
  paymaster = await viem.getContractAt("BondPaymaster", d.paymaster);
else {
  paymaster = await viem.deployContract("BondPaymaster", [
    d.entryPoint,
    d.bankA,
    d.bankB,
    d.token,
    d.cash,
    d.market,
  ]);
  d.paymaster = paymaster.address;
  save();
  console.log(`Paymaster deployed: ${paymaster.address}`);
}
if ((await paymaster.read.getDeposit()) < parseEther("0.04")) {
  const amount = parseEther("0.04") - (await paymaster.read.getDeposit());
  await confirm(await paymaster.write.deposit([], { value: amount }));
  console.log("Sponsor deposit funded");
}
const depositInfo = await client.readContract({
  address: d.entryPoint,
  abi: [
    {
      type: "function",
      name: "getDepositInfo",
      stateMutability: "view",
      inputs: [{ name: "account", type: "address" }],
      outputs: [
        {
          type: "tuple",
          components: [
            { name: "deposit", type: "uint256" },
            { name: "staked", type: "bool" },
            { name: "stake", type: "uint112" },
            { name: "unstakeDelaySec", type: "uint32" },
            { name: "withdrawTime", type: "uint48" },
          ],
        },
      ],
    },
  ] as const,
  functionName: "getDepositInfo",
  args: [d.paymaster],
});
if (!depositInfo.staked) {
  await confirm(
    await paymaster.write.addStake([86400], { value: parseEther("0.005") }),
  );
  console.log("Sponsor stake funded");
}
let env = readFileSync(envFile, "utf8");
const existingKey = env.match(
  /^BOND_RELAYER_PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m,
)?.[1] as Hex | undefined;
const key = existingKey ?? generatePrivateKey();
const relayer = privateKeyToAccount(key);
if (d.relayer && d.relayer.toLowerCase() !== relayer.address.toLowerCase())
  throw new Error("Relayer key does not match the recorded address");
if (!existingKey) {
  env += `\n# Server-only bond transaction submitter; never expose with NEXT_PUBLIC_.\nBOND_RELAYER_PRIVATE_KEY=${key}\n`;
  writeFileSync(envFile, env, { mode: 0o600 });
}
d.relayer = relayer.address;
chmodSync(envFile, 0o600);
save();
const balance = await client.getBalance({ address: relayer.address });
if (balance < parseEther("0.015"))
  await confirm(
    await operator.sendTransaction({
      to: relayer.address,
      value: parseEther("0.015") - balance,
    }),
  );
console.log(`Platform relayer funded: ${relayer.address}`);
console.log(
  "Paymaster and relayer are ready for a sponsored-operation verification.",
);
