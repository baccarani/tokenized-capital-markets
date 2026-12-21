import { network } from "hardhat";
import { formatEther } from "viem";

const { viem } = await network.create();
const client = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const entryPoint = "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108";
console.log({
  chainId: await client.getChainId(),
  operator: wallet.account.address,
  balance: formatEther(
    await client.getBalance({ address: wallet.account.address }),
  ),
  entryPointDeployed: Boolean(await client.getCode({ address: entryPoint })),
});
