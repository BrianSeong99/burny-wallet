export interface BurnyConfig {
  perTxLimit: bigint;
  dailyLimit: bigint;
  totalLimit: bigint;
  expiryTimestamp: bigint;
}

export interface BurnyState {
  frozen: boolean;
  dailySpent: bigint;
  totalSpent: bigint;
  lastResetDay: bigint;
}

export interface BurnyAdmin {
  adminPrefix: bigint;
  adminSuffix: bigint;
  faucetPrefix: bigint;
  faucetSuffix: bigint;
}

export interface BurnyOwner {
  ownerPrefix: bigint;
  ownerSuffix: bigint;
}

export type WalletStatus = "active" | "frozen" | "revoked" | "expired";
