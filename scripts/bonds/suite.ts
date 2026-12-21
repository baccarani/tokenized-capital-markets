import {
  bankOperationGas,
  bankOperationTypedData,
} from "../../frontend/lib/bonds/user-operation.js";
import { createRequire } from "node:module";
import { network } from "hardhat";
import {
  decodeEventLog,
  encodeAbiParameters,
  encodeFunctionData,
  getContract,
  keccak256,
  parseEther,
  stringToHex,
  zeroAddress,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { toPackedUserOperation } from "viem/account-abstraction";

const require = createRequire(import.meta.url);
export type Artifact = { abi: Abi; bytecode: Hex };
export const trex = require("@erc3643org/erc-3643").contracts as Record<
  string,
  Artifact
>;
export const identityArtifact =
  require("@erc3643org/erc-3643/artifacts/@onchain-id/solidity/contracts/Identity.sol/Identity.json") as Artifact;
export const claimIssuerArtifact =
  require("@erc3643org/erc-3643/artifacts/@onchain-id/solidity/contracts/ClaimIssuer.sol/ClaimIssuer.json") as Artifact;
export const entryPointArtifact =
  require("@account-abstraction/contracts/artifacts/EntryPoint.json") as Artifact;
export const CANONICAL_ENTRYPOINT =
  "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" as const;
export const BATCH_MODE = `0x01${"00".repeat(31)}` as Hex;
export type ChainContext = Awaited<ReturnType<typeof network.create>>;
export type BatchCall = { target: Address; value: bigint; data: Hex };
export const encodeBatch = (calls: BatchCall[]) =>
  encodeAbiParameters(
    [
      {
        type: "tuple[]",
        components: [
          { name: "target", type: "address" },
          { name: "value", type: "uint256" },
          { name: "data", type: "bytes" },
        ],
      },
    ],
    [calls],
  );

export async function deployBondSuite(
  context: ChainContext,
  { canonical = false, issue = false, log = (_message: string) => {} } = {},
) {
  const { viem } = context;
  const client = await viem.getPublicClient();
  const [operator] = await viem.getWalletClients();
  const owner = operator.account.address;
  const confirm = async (hash: Hex) => {
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success")
      throw new Error("Bond setup transaction reverted");
    return receipt;
  };
  const deploy = async (artifact: Artifact, args: readonly unknown[] = []) => {
    const receipt = await confirm(
      await operator.deployContract({
        abi: artifact.abi,
        bytecode: artifact.bytecode,
        args,
      }),
    );
    if (!receipt.contractAddress)
      throw new Error("No deployed contract address");
    return getContract({
      address: receipt.contractAddress,
      abi: artifact.abi,
      client: { public: client, wallet: operator },
    });
  };
  const entryPoint = canonical
    ? getContract({
        address: CANONICAL_ENTRYPOINT,
        abi: entryPointArtifact.abi,
        client: { public: client, wallet: operator },
      })
    : await deploy(entryPointArtifact);
  if (!(await client.getCode({ address: entryPoint.address })))
    throw new Error("EntryPoint is not deployed");
  const factory = await viem.deployContract("BondArtifactFactory");
  const initialized = async (name: string, args: readonly unknown[] = []) => {
    log(`Deploying ${name}`);
    const artifact = trex[name];
    const receipt = await confirm(
      await factory.write.deploy([
        artifact.bytecode,
        encodeFunctionData({ abi: artifact.abi, functionName: "init", args }),
      ]),
    );
    const event = receipt.logs
      .map((item) => {
        try {
          return decodeEventLog({ abi: factory.abi, ...item });
        } catch {
          return undefined;
        }
      })
      .find((item) => item?.eventName === "ArtifactDeployed");
    if (!event || event.eventName !== "ArtifactDeployed")
      throw new Error("Missing artifact deployment event");
    return getContract({
      address: event.args.deployed,
      abi: artifact.abi,
      client: { public: client, wallet: operator },
    });
  };
  const topics = await initialized("ClaimTopicsRegistry");
  const issuers = await initialized("TrustedIssuersRegistry");
  const storage = await initialized("IdentityRegistryStorage");
  const registry = await initialized("IdentityRegistry", [
    issuers.address,
    topics.address,
    storage.address,
  ]);
  const compliance = await initialized("ModularCompliance");
  const token = await initialized("Token", [
    registry.address,
    compliance.address,
    "Canadian Tokenized Bond",
    "CABOND",
    0,
    zeroAddress,
  ]);
  await confirm(await storage.write.bindIdentityRegistry([registry.address]));
  await confirm(await registry.write.addAgent([owner]));
  const claimIssuer = await deploy(claimIssuerArtifact, [owner]);
  await confirm(
    await claimIssuer.write.addKey([
      keccak256(encodeAbiParameters([{ type: "address" }], [owner])),
      3n,
      1n,
    ]),
  );
  await confirm(await topics.write.addClaimTopic([1n]));
  await confirm(
    await issuers.write.addTrustedIssuer([claimIssuer.address, [1n]]),
  );
  log("Deploying Canadian bank accounts and settlement");
  const bankA = await viem.deployContract("BankBondAccount", [
    "Canadian Bank A",
    owner,
    entryPoint.address,
  ]);
  const bankB = await viem.deployContract("BankBondAccount", [
    "Canadian Bank B",
    owner,
    entryPoint.address,
  ]);
  const cash = await viem.deployContract("BondSettlementCash", [owner]);
  const market = await viem.deployContract("BondMarket", [
    token.address,
    cash.address,
    bankA.address,
    bankB.address,
    owner,
  ]);
  const identities: Address[] = [];
  for (const [name, account] of [
    ["Canadian Bank A", bankA.address],
    ["Canadian Bank B", bankB.address],
    ["Settlement escrow", market.address],
  ] as const) {
    const identity = await deploy(identityArtifact, [owner, false]);
    const data = stringToHex(
      `${name}: synthetic PoC eligibility; not real KYC`,
    );
    const hash = keccak256(
      encodeAbiParameters(
        [{ type: "address" }, { type: "uint256" }, { type: "bytes" }],
        [identity.address, 1n, data],
      ),
    );
    const signature = await operator.signMessage({ message: { raw: hash } });
    await confirm(
      await identity.write.addClaim([
        1n,
        1n,
        claimIssuer.address,
        signature,
        data,
        "",
      ]),
    );
    await confirm(
      await registry.write.registerIdentity([account, identity.address, 124]),
    );
    if (!(await registry.read.isVerified([account])))
      throw new Error(`Identity verification failed for ${name}`);
    identities.push(identity.address);
  }
  await confirm(await token.write.addAgent([market.address]));
  // Only the market controls mint/burn; the operator can pause/freeze via the
  // upstream agent role, so do not grant that broader role just for UI access.
  await confirm(await token.write.addAgent([owner]));
  await confirm(await token.write.unpause());
  await confirm(await token.write.removeAgent([owner]));
  for (const bank of [bankA, bankB]) {
    for (const target of [token.address, cash.address, market.address])
      await confirm(await bank.write.setTargetAllowed([target, true]));
    await confirm(
      await entryPoint.write.depositTo([bank.address], {
        value: parseEther("0.002"),
      }),
    );
  }
  await confirm(await cash.write.mint([bankB.address, 1_000_000_000n]));
  // Explicit simulated reserve for five coupon payments; real cash is not used.
  await confirm(await cash.write.mint([bankA.address, 211_500_000n]));
  if (issue) await confirm(await market.write.issue());
  const deploymentBlock = await client.getBlockNumber();
  log(`ERC-3643 suite ${issue ? "issued" : "ready for issuance"}; all three identities verified`);
  return {
    client,
    operator,
    confirm,
    entryPoint,
    factory,
    token,
    cash,
    registry,
    compliance,
    topics,
    issuers,
    storage,
    claimIssuer,
    identities,
    bankA,
    bankB,
    market,
    deploymentBlock,
  };
}

export type BondSuite = Awaited<ReturnType<typeof deployBondSuite>>;
export async function executeBank(
  suite: Pick<
    BondSuite,
    "client" | "operator" | "confirm" | "entryPoint" | "bankA"
  >,
  account: Address,
  calls: BatchCall[],
  erc4337 = true,
) {
  const callData = encodeFunctionData({
    abi: suite.bankA.abi,
    functionName: "execute",
    args: [BATCH_MODE, encodeBatch(calls)],
  });
  if (!erc4337)
    return suite.confirm(
      await suite.operator.sendTransaction({ to: account, data: callData }),
    );
  const fees = await suite.client.estimateFeesPerGas();
  const budget = bankOperationGas(
    await suite.client.estimateGas({
      account: suite.entryPoint.address,
      to: account,
      data: callData,
    }),
  );
  const operation = {
    sender: account,
    nonce: (await suite.entryPoint.read.getNonce([account, 0n])) as bigint,
    callData,
    callGasLimit: budget.callGasLimit,
    verificationGasLimit: budget.verificationGasLimit,
    preVerificationGas: budget.preVerificationGas,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    signature: "0x" as Hex,
  };
  operation.signature = await suite.operator.signTypedData(
    bankOperationTypedData({
      chainId: await suite.client.getChainId(),
      entryPointAddress: suite.entryPoint.address,
      userOperation: operation,
    }),
  );
  const packed = toPackedUserOperation(operation);
  const receipt = await suite.confirm(
    await suite.entryPoint.write.handleOps(
      [[packed], suite.operator.account.address],
      { gas: budget.transactionGas },
    ),
  );
  const event = receipt.logs
    .map((item) => {
      try {
        return decodeEventLog({ abi: entryPointArtifact.abi, ...item });
      } catch {
        return undefined;
      }
    })
    .find((item) => item?.eventName === "UserOperationEvent");
  if (!event || !(event.args as { success: boolean }).success)
    throw new Error(
      `ERC-4337 account execution reverted: ${receipt.transactionHash}`,
    );
  return receipt;
}

export function contractCall(
  artifact: { abi: Abi; address: Address },
  functionName: string,
  args: readonly unknown[] = [],
): BatchCall {
  return {
    target: artifact.address,
    value: 0n,
    data: encodeFunctionData({ abi: artifact.abi, functionName, args }),
  };
}
