import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  recoverAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  bankBondAccountAbi,
  bondPaymasterAbi,
  entryPointAbi,
} from "@/lib/bonds/abi";
import { bondDeployment } from "@/lib/bonds/config";
import {
  parseSponsoredOperation,
  sponsoredOperationLimits,
} from "@/lib/bonds/sponsorship";

export const runtime = "nodejs";
export const maxDuration = 60;
let queue: Promise<unknown> = Promise.resolve();
const pendingBanks = new Set<string>();
const completed = new Map<
  string,
  { hash: Hex; userOpHash: Hex; sponsor: string; gasCost: string }
>();
const recentOperations = new Map<string, number[]>();

function services() {
  const d = bondDeployment;
  const key = process.env.BOND_RELAYER_PRIVATE_KEY;
  const rpc = process.env.ALCHEMY_RPC_URL;
  if (
    !d?.paymaster ||
    !d.relayer ||
    !key ||
    !/^0x[0-9a-fA-F]{64}$/.test(key) ||
    !rpc
  )
    return undefined;
  const account = privateKeyToAccount(key as Hex);
  if (account.address.toLowerCase() !== d.relayer.toLowerCase())
    return undefined;
  const transport = http(rpc, { timeout: 30_000, retryCount: 1 });
  return {
    d,
    account,
    client: createPublicClient({ chain: sepolia, transport }),
    wallet: createWalletClient({ account, chain: sepolia, transport }),
  };
}

export async function GET() {
  try {
    const s = services();
    return Response.json(
      {
        available: Boolean(s),
        relayer: s?.account.address,
        sponsor: s?.d.paymaster,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ available: false });
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json(
      { error: "Same-origin request required." },
      { status: 403 },
    );
  const s = services();
  if (!s?.d.paymaster)
    return Response.json(
      { error: "Platform gas sponsorship is unavailable." },
      { status: 503 },
    );
  const paymaster = s.d.paymaster;
  let operation;
  try {
    if (Number(request.headers.get("content-length") ?? 0) > 32_000)
      throw new Error("Operation is too large.");
    const text = await request.text();
    if (text.length > 32_000) throw new Error("Operation is too large.");
    const body = JSON.parse(text);
    operation = parseSponsoredOperation(body.operation, {
      ...s.d,
      paymaster: paymaster,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid operation." },
      { status: 400 },
    );
  }
  const op = operation;
  const bank = op.sender.toLowerCase();
  if (pendingBanks.has(bank))
    return Response.json(
      { error: "This bank already has an operation in progress." },
      { status: 409 },
    );
  pendingBanks.add(bank);
  const run = queue
    .catch(() => {})
    .then(async () => {
      if ((await s.client.getChainId()) !== 11155111)
        throw new Error("Platform RPC must serve Sepolia.");
      const userOpHash = await s.client.readContract({
        address: s.d.entryPoint,
        abi: entryPointAbi,
        functionName: "getUserOpHash",
        args: [op],
      });
      const cached = completed.get(userOpHash);
      if (cached) return cached;
      const signer = await s.client.readContract({
        address: op.sender,
        abi: bankBondAccountAbi,
        functionName: "signer",
      });
      if (
        (
          await recoverAddress({ hash: userOpHash, signature: op.signature })
        ).toLowerCase() !== signer.toLowerCase()
      )
        throw new Error("The bank operation signature is invalid.");
      const recent = (recentOperations.get(bank) ?? []).filter(
        (time) => time > Date.now() - 60_000,
      );
      if (recent.length >= 6)
        throw new Error("Bank operation limit reached. Try again in a minute.");
      const nonce = await s.client.readContract({
        address: s.d.entryPoint,
        abi: entryPointAbi,
        functionName: "getNonce",
        args: [op.sender, 0n],
      });
      if (nonce !== op.nonce)
        throw new Error("The bank nonce changed. Refresh and sign again.");
      const limits = sponsoredOperationLimits(op);
      const deposit = await s.client.readContract({
        address: paymaster,
        abi: bondPaymasterAbi,
        functionName: "getDeposit",
      });
      if (deposit < limits.maxCost)
        throw new Error("The platform gas sponsor needs a deposit top-up.");
      const relayerBalance = await s.client.getBalance({
        address: s.account.address,
      });
      if (relayerBalance < limits.transactionGas * limits.maxFee)
        throw new Error("The platform submitter needs a gas top-up.");
      // Validate the sponsor's exact on-chain policy and simulate the bank batch
      // before spending the relayer's gas. No caller-controlled target is relayed.
      await s.client.simulateContract({
        address: paymaster,
        abi: bondPaymasterAbi,
        functionName: "validatePaymasterUserOp",
        args: [op, userOpHash, limits.maxCost],
        account: s.d.entryPoint,
      });
      await s.client.call({
        account: s.d.entryPoint,
        to: op.sender,
        data: op.callData,
        gas: limits.callGas,
      });
      await s.client.simulateContract({
        address: s.d.entryPoint,
        abi: entryPointAbi,
        functionName: "handleOps",
        args: [[op], s.account.address],
        account: s.account.address,
        gas: limits.transactionGas,
      });
      recentOperations.set(bank, [...recent, Date.now()]);
      const hash = await s.wallet.writeContract({
        address: s.d.entryPoint,
        abi: entryPointAbi,
        functionName: "handleOps",
        args: [[op], s.account.address],
        gas: limits.transactionGas,
        maxFeePerGas: limits.maxFee,
        maxPriorityFeePerGas: limits.priorityFee,
      });
      const receipt = await s.client.waitForTransactionReceipt({
        hash,
        timeout: 50_000,
      });
      const event = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({
              abi: entryPointAbi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return undefined;
          }
        })
        .find(
          (item) =>
            item?.eventName === "UserOperationEvent" &&
            item.args.userOpHash === userOpHash,
        );
      if (
        receipt.status !== "success" ||
        !event ||
        event.eventName !== "UserOperationEvent" ||
        !event.args.success ||
        event.args.paymaster.toLowerCase() !== paymaster.toLowerCase()
      )
        throw new Error(`Sponsored execution failed. Inspect receipt ${hash}.`);
      const result = {
        hash,
        userOpHash,
        sponsor: paymaster,
        gasCost: event.args.actualGasCost.toString(),
      };
      if (completed.size >= 100)
        completed.delete(completed.keys().next().value!);
      completed.set(userOpHash, result);
      return result;
    });
  queue = run;
  try {
    return Response.json(await run);
  } catch (error) {
    const e = error as { shortMessage?: string; message?: string };
    return Response.json(
      {
        error: (
          e.shortMessage ??
          e.message ??
          "Platform could not submit this operation."
        ).slice(0, 300),
      },
      { status: 400 },
    );
  } finally {
    pendingBanks.delete(bank);
  }
}
