import { render, screen } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@miden-sdk/react", () => import("@/__tests__/mocks/miden-sdk-react"));

import { WalletStatus } from "../WalletStatus";
import type { BurnyConfig, BurnyState, BurnyOwner } from "@/types/burny";

const defaultConfig: BurnyConfig = {
  perTxLimit: 50000000000n, // 500
  dailyLimit: 200000000000n, // 2000
  totalLimit: 1000000000000n, // 10000
  expiryTimestamp: BigInt(Math.floor(Date.now() / 1000) + 86400 * 365),
};

const defaultState: BurnyState = {
  frozen: false,
  dailySpent: 80000000000n, // 800
  totalSpent: 300000000000n, // 3000
  lastResetDay: 19675n,
};

const defaultOwner: BurnyOwner = {
  ownerPrefix: 10n,
  ownerSuffix: 20n,
};

describe("WalletStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows loading when config is null", () => {
    render(
      <WalletStatus
        config={null}
        state={null}
        owner={null}
        status={null}
        balance={0n}
        dailyRemaining={null}
        totalRemaining={null}
      />,
    );
    expect(screen.getByText("Loading wallet...")).toBeInTheDocument();
  });

  it("displays balance and active status", () => {
    render(
      <WalletStatus
        config={defaultConfig}
        state={defaultState}
        owner={defaultOwner}
        status="active"
        balance={700000000000n}
        dailyRemaining={120000000000n}
        totalRemaining={700000000000n}
      />,
    );
    expect(screen.getByText(/tokens/)).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("displays frozen status badge", () => {
    render(
      <WalletStatus
        config={defaultConfig}
        state={{ ...defaultState, frozen: true }}
        owner={defaultOwner}
        status="frozen"
        balance={0n}
        dailyRemaining={0n}
        totalRemaining={0n}
      />,
    );
    expect(screen.getByText("Frozen")).toBeInTheDocument();
  });

  it("displays revoked status when owner is zeroed", () => {
    render(
      <WalletStatus
        config={defaultConfig}
        state={defaultState}
        owner={{ ownerPrefix: 0n, ownerSuffix: 0n }}
        status="revoked"
        balance={0n}
        dailyRemaining={0n}
        totalRemaining={0n}
      />,
    );
    expect(screen.getAllByText("Revoked").length).toBeGreaterThanOrEqual(2);
  });

  it("shows progress bars for daily and total budgets", () => {
    render(
      <WalletStatus
        config={defaultConfig}
        state={defaultState}
        owner={defaultOwner}
        status="active"
        balance={700000000000n}
        dailyRemaining={120000000000n}
        totalRemaining={700000000000n}
      />,
    );
    expect(screen.getByText("Daily budget")).toBeInTheDocument();
    expect(screen.getByText("Total budget")).toBeInTheDocument();
  });

  it("shows expiry date when set", () => {
    const futureDate = new Date(Number(defaultConfig.expiryTimestamp) * 1000).toLocaleDateString();
    render(
      <WalletStatus
        config={defaultConfig}
        state={defaultState}
        owner={defaultOwner}
        status="active"
        balance={0n}
        dailyRemaining={0n}
        totalRemaining={0n}
      />,
    );
    expect(screen.getByText(futureDate)).toBeInTheDocument();
  });
});
