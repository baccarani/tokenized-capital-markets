<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Dashboard completion criteria

- Run `npm run check` from `frontend/` and resolve failures before calling the change complete.
- With the configured app running, run `npm run check:rpc`. A production build alone does not verify live data.
- For bond changes, also run `npm run check:bonds` and wait for the live bond balances, orders, identities, and ERC-4337 receipts. Keep private Besu/CCIP marked pending until actually integrated. Use Canadian Bank A and Canadian Bank B in all product copy.
- For relayer or sponsorship changes, run `npm run check:relay`. Keep bank actions on the sponsored, single-signature path; label issuer-paid maintenance separately. Never expose `BOND_RELAYER_PRIVATE_KEY` through public environment variables, manifests, logs, or browser assets.
- In the browser, wait until the entities, balances, and reconciliation trail finish loading. Inspect runtime errors, both use-case routes, and sidebar collapse/expand. Loading placeholders are not successful verification.
- If a treasury wallet is already connected, verify entity dropdowns populate without sending a transaction. Otherwise disclose that the connected treasury state was not verified.
- Preserve regression coverage for the provider's inclusive 10,000-block log limit and fallback splitting. Never assume a provider supports a larger range because other RPC methods work.
