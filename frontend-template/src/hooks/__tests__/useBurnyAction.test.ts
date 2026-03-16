import { renderHook, act } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

// Mock the SDK
vi.mock("@miden-sdk/react", () => import("@/__tests__/mocks/miden-sdk-react"));

// Mock wallet adapter
const mockRequestTransaction = vi.fn(async () => ({}));
vi.mock("@miden-sdk/miden-wallet-adapter", () => ({
  useWallet: vi.fn(() => ({
    address: "mtst1admin123",
    connected: true,
    requestTransaction: mockRequestTransaction,
  })),
  Transaction: {
    createCustomTransaction: vi.fn((_sender: string, _target: string, req: unknown) => req),
  },
}));

// Mock fetch globally
const mockFetch = vi.fn(() =>
  Promise.resolve({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
  }),
);
vi.stubGlobal("fetch", mockFetch);

vi.mock("@miden-sdk/miden-sdk", () => {
  const mockFelt = (val: bigint) => ({ asInt: () => val, value: val });
  return {
    Package: { deserialize: vi.fn(() => ({})) },
    NoteScript: { fromPackage: vi.fn(() => ({})) },
    Note: vi.fn(function (_assets: unknown, _metadata: unknown, _recipient: unknown) {
      return { _assets, _metadata, _recipient };
    }),
    NoteAssets: vi.fn(function (assets?: unknown[]) {
      return { assets: assets ?? [] };
    }),
    NoteMetadata: vi.fn(function () {
      const obj = { withAttachment: vi.fn(() => obj) };
      return obj;
    }),
    NoteRecipient: vi.fn(function () { return {}; }),
    NoteInputs: vi.fn(function (feltArray: unknown) { return { feltArray }; }),
    NoteTag: {
      withAccountTarget: vi.fn(() => ({ asU32: () => 42 })),
    },
    NoteType: { Public: 1 },
    NoteAttachment: {
      newNetworkAccountTarget: vi.fn(() => ({})),
    },
    NoteExecutionHint: { always: vi.fn(() => ({})) },
    OutputNote: { full: vi.fn((note: unknown) => note) },
    OutputNoteArray: vi.fn(function (notes: unknown[]) { return { notes }; }),
    TransactionRequestBuilder: vi.fn(function () {
      const obj = {
        withOwnOutputNotes: vi.fn(() => obj),
        build: vi.fn(() => ({})),
      };
      return obj;
    }),
    AccountId: {
      fromBech32: vi.fn((addr: string) => ({
        prefix: () => mockFelt(100n),
        suffix: () => mockFelt(200n),
        toBech32: () => addr,
      })),
    },
    Felt: vi.fn(function (val: bigint) { return { asInt: () => val, value: val }; }),
    FeltArray: vi.fn(function (elements?: unknown[]) {
      return { elements: elements ?? [], push: vi.fn() };
    }),
    FungibleAsset: vi.fn(function (_faucetId: unknown, _amount: bigint) {
      return { _faucetId, _amount };
    }),
    Word: {
      newFromFelts: vi.fn((felts: unknown[]) => ({
        toFelts: () => felts,
      })),
    },
  };
});

vi.mock("@/lib/miden", () => ({
  randomWord: vi.fn(() => ({
    toFelts: () => [
      { asInt: () => 1n },
      { asInt: () => 2n },
      { asInt: () => 3n },
      { asInt: () => 4n },
    ],
  })),
}));

// Mock config to set NETWORK_SYNC_DELAY_MS to 0
vi.mock("@/config", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/config")>();
  return {
    ...original,
    NETWORK_SYNC_DELAY_MS: 0,
  };
});

import { useWallet } from "@miden-sdk/miden-wallet-adapter";
import { useBurnyAction } from "../useBurnyAction";

const WALLET_ADDR = "mtst1burnytest123";

describe("useBurnyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(() =>
      Promise.resolve({
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      }),
    );
    mockRequestTransaction.mockImplementation(async () => ({}));
    vi.mocked(useWallet).mockReturnValue({
      address: "mtst1admin123",
      connected: true,
      requestTransaction: mockRequestTransaction,
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns all action functions", () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    expect(result.current.fund).toBeTypeOf("function");
    expect(result.current.spend).toBeTypeOf("function");
    expect(result.current.freeze).toBeTypeOf("function");
    expect(result.current.unfreeze).toBeTypeOf("function");
    expect(result.current.sweep).toBeTypeOf("function");
    expect(result.current.adjustLimits).toBeTypeOf("function");
    expect(result.current.resetDaily).toBeTypeOf("function");
    expect(result.current.revoke).toBeTypeOf("function");
    expect(result.current.assign).toBeTypeOf("function");
    expect(result.current.isSubmitting).toBe(false);
    expect(result.current.isWaiting).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("fund loads fund_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.fund(1000n, "mtst1faucet123");
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/fund_note.masp");
  });

  it("freeze loads admin_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.freeze();
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/admin_note.masp");
  });

  it("unfreeze loads admin_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.unfreeze();
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/admin_note.masp");
  });

  it("spend loads spend_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.spend(500n, "mtst1merchant123");
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/spend_note.masp");
  });

  it("sweep loads sweep_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.sweep();
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/sweep_note.masp");
  });

  it("adjustLimits loads adjust_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.adjustLimits(100n, 500n, 2000n);
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/adjust_note.masp");
  });

  it("resetDaily loads adjust_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.resetDaily();
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/adjust_note.masp");
  });

  it("revoke loads access_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.revoke();
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/access_note.masp");
  });

  it("assign loads access_note.masp package", async () => {
    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.assign("mtst1newowner123");
    });
    expect(mockFetch).toHaveBeenCalledWith("/packages/access_note.masp");
  });

  it("sets error on transaction failure", async () => {
    mockRequestTransaction.mockImplementation(async () => {
      throw new Error("Transaction rejected");
    });

    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.freeze();
    });
    expect(result.current.error).toBe("Transaction rejected");
    expect(result.current.isSubmitting).toBe(false);
  });

  it("does nothing when wallet not connected", async () => {
    vi.mocked(useWallet).mockReturnValue({
      address: null,
      connected: false,
      requestTransaction: null,
    } as never);

    const { result } = renderHook(() => useBurnyAction(WALLET_ADDR));
    await act(async () => {
      await result.current.freeze();
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
