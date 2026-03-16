import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@miden-sdk/react", () => import("@/__tests__/mocks/miden-sdk-react"));

import { EmployeePanel } from "../EmployeePanel";
import type { BurnyConfig } from "@/types/burny";

const defaultConfig: BurnyConfig = {
  perTxLimit: 50000000000n,
  dailyLimit: 200000000000n,
  totalLimit: 1000000000000n,
  expiryTimestamp: BigInt(Math.floor(Date.now() / 1000) + 86400 * 365),
};

const defaultProps = {
  config: defaultConfig,
  status: "active" as const,
  balance: 700000000000n,
  dailyRemaining: 120000000000n,
  totalRemaining: 700000000000n,
  spend: vi.fn(async () => {}),
  isSubmitting: false,
  isWaiting: false,
  error: null,
};

describe("EmployeePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders spend heading", () => {
    render(<EmployeePanel {...defaultProps} />);
    expect(screen.getByText("Spend")).toBeInTheDocument();
  });

  it("displays budget summary", () => {
    render(<EmployeePanel {...defaultProps} />);
    expect(screen.getByText("Balance")).toBeInTheDocument();
    expect(screen.getByText("Per-tx max")).toBeInTheDocument();
    expect(screen.getByText("Daily remaining")).toBeInTheDocument();
    expect(screen.getByText("Total remaining")).toBeInTheDocument();
  });

  it("shows warning when wallet is frozen", () => {
    render(<EmployeePanel {...defaultProps} status="frozen" />);
    expect(screen.getByText(/Wallet is frozen/)).toBeInTheDocument();
  });

  it("shows warning when wallet is revoked", () => {
    render(<EmployeePanel {...defaultProps} status="revoked" />);
    expect(screen.getByText(/Wallet is revoked/)).toBeInTheDocument();
  });

  it("disables inputs when wallet is not active", () => {
    render(<EmployeePanel {...defaultProps} status="frozen" />);
    const inputs = screen.getAllByRole("textbox");
    inputs.forEach((input) => {
      expect(input).toBeDisabled();
    });
    expect(screen.getByText("Send Payment")).toBeDisabled();
  });

  it("disables send button without inputs", () => {
    render(<EmployeePanel {...defaultProps} />);
    expect(screen.getByText("Send Payment")).toBeDisabled();
  });

  it("enables send button with valid inputs", async () => {
    render(<EmployeePanel {...defaultProps} />);
    const user = userEvent.setup();
    const inputs = screen.getAllByRole("textbox");

    await user.type(inputs[0], "mtst1merchant123");
    await user.type(inputs[1], "1.5");
    expect(screen.getByText("Send Payment")).toBeEnabled();
  });

  it("shows error message", () => {
    render(<EmployeePanel {...defaultProps} error="Spend limit exceeded" />);
    expect(screen.getByText("Spend limit exceeded")).toBeInTheDocument();
  });

  it("shows submitting status", () => {
    render(<EmployeePanel {...defaultProps} isSubmitting />);
    expect(screen.getByText("Submitting...")).toBeInTheDocument();
  });
});
