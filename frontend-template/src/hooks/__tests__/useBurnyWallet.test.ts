import { renderHook } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@miden-sdk/react", () => import("@/__tests__/mocks/miden-sdk-react"));

import { useAccount, useImportAccount } from "@miden-sdk/react";
import { useBurnyWallet } from "../useBurnyWallet";

const WALLET_ADDR = "mtst1burnytest123";

// Helper to create a mock Word from 4 bigints
function mockWord(values: [bigint, bigint, bigint, bigint]) {
  return { toU64s: () => values };
}

// Build mock account with storage slots
function mockAccountWithStorage(slots: Record<string, ReturnType<typeof mockWord> | null>) {
  return {
    id: WALLET_ADDR,
    nonce: 1n,
    bech32id: () => WALLET_ADDR,
    storage: () => ({
      getItem: (name: string) => slots[name] ?? null,
      getMapItem: vi.fn(),
    }),
  };
}

describe("useBurnyWallet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null values when account is not loaded", () => {
    vi.mocked(useAccount).mockReturnValue({
      account: null,
      assets: [],
      isLoading: true,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.config).toBeNull();
    expect(result.current.state).toBeNull();
    expect(result.current.admin).toBeNull();
    expect(result.current.owner).toBeNull();
    expect(result.current.status).toBeNull();
    expect(result.current.isLoading).toBe(true);
  });

  it("parses config slot correctly", () => {
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, 1700000000n]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 100n, 500n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [{ assetId: "test", amount: 5000n, symbol: "TEST", decimals: 8 }],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 5000n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.config).toEqual({
      perTxLimit: 500n,
      dailyLimit: 2000n,
      totalLimit: 10000n,
      expiryTimestamp: 1700000000n,
    });
  });

  it("parses state slot correctly", () => {
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, 1700000000n]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([1n, 300n, 800n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.state).toEqual({
      frozen: true,
      dailySpent: 300n,
      totalSpent: 800n,
      lastResetDay: 19675n,
    });
  });

  it("derives 'active' status for normal wallet", () => {
    // Set expiry far in the future
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 86400 * 365);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, futureExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 100n, 500n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.status).toBe("active");
  });

  it("derives 'frozen' status", () => {
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 86400 * 365);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, futureExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([1n, 100n, 500n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.status).toBe("frozen");
  });

  it("derives 'revoked' status when owner is zeroed", () => {
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 86400 * 365);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, futureExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 0n, 0n, 0n]),
      "miden::component::miden_burny_wallet::owner": mockWord([0n, 0n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.status).toBe("revoked");
  });

  it("derives 'expired' status when expiry is in the past", () => {
    const pastExpiry = BigInt(Math.floor(Date.now() / 1000) - 86400);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, pastExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 0n, 0n, 0n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.status).toBe("expired");
  });

  it("computes remaining budgets correctly", () => {
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 86400 * 365);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, futureExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 800n, 3000n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [{ assetId: "test", amount: 7000n, symbol: "TEST", decimals: 8 }],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 7000n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.dailyRemaining).toBe(1200n); // 2000 - 800
    expect(result.current.totalRemaining).toBe(7000n); // 10000 - 3000
    expect(result.current.balance).toBe(7000n);
  });

  it("clamps remaining to 0 when overspent", () => {
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 86400 * 365);
    const account = mockAccountWithStorage({
      "miden::component::miden_burny_wallet::config": mockWord([500n, 2000n, 10000n, futureExpiry]),
      "miden::component::miden_burny_wallet::admin": mockWord([1n, 2n, 3n, 4n]),
      "miden::component::miden_burny_wallet::state": mockWord([0n, 2500n, 10500n, 19675n]),
      "miden::component::miden_burny_wallet::owner": mockWord([10n, 20n, 0n, 0n]),
    });
    vi.mocked(useAccount).mockReturnValue({
      account: account as never,
      assets: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      getBalance: vi.fn(() => 0n),
    });

    const { result } = renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(result.current.dailyRemaining).toBe(0n);
    expect(result.current.totalRemaining).toBe(0n);
  });

  it("imports account on mount", () => {
    const mockImport = vi.fn(async () => ({}));
    vi.mocked(useImportAccount).mockReturnValue({
      importAccount: mockImport as never,
      account: null,
      isImporting: false,
      error: null,
      reset: vi.fn(),
    });

    renderHook(() => useBurnyWallet(WALLET_ADDR));
    expect(mockImport).toHaveBeenCalledWith({ type: "id", accountId: WALLET_ADDR });
  });
});
