// Network counter account deployed on Miden testnet
export const COUNTER_ADDRESS = "mtst1aru8adnrqspgcsr3drk2n990lyc070ll";

// StorageMap slot name for the counter
export const COUNTER_SLOT_NAME =
  "miden::component::miden_counter_account::count_map";

// Block explorer base URL
export const EXPLORER_BASE_URL = "https://testnet.midenscan.com";

// Delay (ms) to wait for the network to process a note before re-syncing
export const NETWORK_SYNC_DELAY_MS = 10_000;

// Application display name (used by wallet adapter)
export const APP_NAME = "Burny — Corporate Cards";

// ---------------------------------------------------------------------------
// Burny Wallet
// ---------------------------------------------------------------------------

// Burny wallet deployed on Miden testnet (set after deployment)
export const BURNY_WALLET_ADDRESS = "";

// Storage slot names (must match contract storage layout)
export const BURNY_CONFIG_SLOT =
  "miden::component::miden_burny_wallet::config";
export const BURNY_ADMIN_SLOT =
  "miden::component::miden_burny_wallet::admin";
export const BURNY_STATE_SLOT =
  "miden::component::miden_burny_wallet::state";
export const BURNY_OWNER_SLOT =
  "miden::component::miden_burny_wallet::owner";

// Admin note op codes
export const OP_FREEZE = 1n;
export const OP_UNFREEZE = 2n;
export const OP_SWEEP = 3n;
export const OP_ADJUST_LIMITS = 4n;
export const OP_RESET_DAILY = 5n;
export const OP_REVOKE = 6n;
export const OP_ASSIGN = 7n;

// Note package paths (loaded at runtime from public/)
export const BURNY_PACKAGES = {
  wallet: "/packages/burny_wallet.masp",
  fund: "/packages/fund_note.masp",
  spend: "/packages/spend_note.masp",
  admin: "/packages/admin_note.masp",
  sweep: "/packages/sweep_note.masp",
  adjust: "/packages/adjust_note.masp",
  access: "/packages/access_note.masp",
} as const;

// Miden SDK configuration — override via environment variables
export const MIDEN_RPC_URL =
  import.meta.env.VITE_MIDEN_RPC_URL ?? "testnet";
export const MIDEN_PROVER =
  (import.meta.env.VITE_MIDEN_PROVER as "testnet" | "local") ?? "testnet";
