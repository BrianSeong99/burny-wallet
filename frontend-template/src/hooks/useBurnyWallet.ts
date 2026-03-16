import { useMemo, useEffect } from "react";
import {
  useSyncState,
  useAccount,
  useImportAccount,
} from "@miden-sdk/react";
import {
  BURNY_CONFIG_SLOT,
  BURNY_ADMIN_SLOT,
  BURNY_STATE_SLOT,
  BURNY_OWNER_SLOT,
  EXPLORER_BASE_URL,
} from "@/config";
import type {
  BurnyConfig,
  BurnyState,
  BurnyAdmin,
  BurnyOwner,
  WalletStatus,
} from "@/types/burny";

export function useBurnyWallet(walletAddress: string) {
  const { importAccount } = useImportAccount();
  const { account, assets, isLoading, error, refetch } =
    useAccount(walletAddress);
  const { syncHeight } = useSyncState();

  // Import the burny wallet account so the local client tracks it
  useEffect(() => {
    if (walletAddress) {
      importAccount({ type: "id", accountId: walletAddress }).catch(() => {});
    }
  }, [importAccount, walletAddress]);

  // Parse storage slots into typed structs
  const config = useMemo<BurnyConfig | null>(() => {
    if (!account) return null;
    const word = account.storage().getItem(BURNY_CONFIG_SLOT);
    if (!word) return null;
    const felts = word.toU64s();
    return {
      perTxLimit: felts[0],
      dailyLimit: felts[1],
      totalLimit: felts[2],
      expiryTimestamp: felts[3],
    };
  }, [account]);

  const admin = useMemo<BurnyAdmin | null>(() => {
    if (!account) return null;
    const word = account.storage().getItem(BURNY_ADMIN_SLOT);
    if (!word) return null;
    const felts = word.toU64s();
    return {
      adminPrefix: felts[0],
      adminSuffix: felts[1],
      faucetPrefix: felts[2],
      faucetSuffix: felts[3],
    };
  }, [account]);

  const state = useMemo<BurnyState | null>(() => {
    if (!account) return null;
    const word = account.storage().getItem(BURNY_STATE_SLOT);
    if (!word) return null;
    const felts = word.toU64s();
    return {
      frozen: felts[0] !== 0n,
      dailySpent: felts[1],
      totalSpent: felts[2],
      lastResetDay: felts[3],
    };
  }, [account]);

  const owner = useMemo<BurnyOwner | null>(() => {
    if (!account) return null;
    const word = account.storage().getItem(BURNY_OWNER_SLOT);
    if (!word) return null;
    const felts = word.toU64s();
    return {
      ownerPrefix: felts[0],
      ownerSuffix: felts[1],
    };
  }, [account]);

  // Derive wallet status
  const status = useMemo<WalletStatus | null>(() => {
    if (!config || !state || !owner) return null;
    if (owner.ownerPrefix === 0n && owner.ownerSuffix === 0n) return "revoked";
    if (state.frozen) return "frozen";
    // Check expiry: if expiryTimestamp > 0 and current time could be past it
    // (We can't check real time here — the contract checks at tx time.
    //  We use a best-effort check based on the expiry value.)
    if (config.expiryTimestamp > 0n && config.expiryTimestamp < BigInt(Math.floor(Date.now() / 1000))) {
      return "expired";
    }
    return "active";
  }, [config, state, owner]);

  // Compute remaining budgets
  const dailyRemaining = useMemo(() => {
    if (!config || !state) return null;
    const remaining = config.dailyLimit - state.dailySpent;
    return remaining > 0n ? remaining : 0n;
  }, [config, state]);

  const totalRemaining = useMemo(() => {
    if (!config || !state) return null;
    const remaining = config.totalLimit - state.totalSpent;
    return remaining > 0n ? remaining : 0n;
  }, [config, state]);

  // Get balance from first asset (the faucet token)
  const balance = useMemo(() => {
    if (!assets || assets.length === 0) return 0n;
    return assets[0].amount;
  }, [assets]);

  return {
    config,
    state,
    admin,
    owner,
    status,
    balance,
    dailyRemaining,
    totalRemaining,
    isLoading,
    error,
    refetch,
    syncHeight,
    explorerUrl: `${EXPLORER_BASE_URL}/account/${walletAddress}`,
  };
}
