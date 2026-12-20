import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";

// All reads go through the /api/rpc proxy so the Alchemy URL stays server-side.
// Writes are signed by the wallet the user picks. Connectors are populated by
// EIP-6963 discovery (one per installed wallet) rather than a bare
// `injected()` connector, so we never connect through an ambiguous
// `window.ethereum` that another extension may have hijacked.
export const wagmiConfig = createConfig({
  chains: [sepolia],
  ssr: true,
  transports: {
    [sepolia.id]: http("/api/rpc", { timeout: 30_000 }),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
