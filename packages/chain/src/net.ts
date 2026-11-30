// QoreChain Diana testnet (prompt §5; eth_chainId 0x2648 and network "qorechain-diana" checked 2026-11-30).
// CORS is open (*) on all three endpoints (checked 2026-11-30), so browsers can use them directly.
export const NET = {
  chainId: 9800,
  cosmosChainId: "qorechain-diana",
  rpc: "https://rpc-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  evm: "https://evm-testnet.qore.host",
  explorerTx: "https://dashboard.qorechain.io/explorer/tx/",
} as const;

/** 1 uqor = 1e12 wei (EVM 18 decimals vs uqor 6). */
export const WEI_PER_UQOR = 1_000_000_000_000n;
