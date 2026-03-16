import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";

import { AdminPanel } from "../AdminPanel";

const defaultProps = {
  status: "active" as const,
  fund: vi.fn(async () => {}),
  freeze: vi.fn(async () => {}),
  unfreeze: vi.fn(async () => {}),
  sweep: vi.fn(async () => {}),
  adjustLimits: vi.fn(async () => {}),
  resetDaily: vi.fn(async () => {}),
  revoke: vi.fn(async () => {}),
  assign: vi.fn(async () => {}),
  faucetAddress: "mtst1faucet123",
  isSubmitting: false,
  isWaiting: false,
  error: null,
};

describe("AdminPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders admin controls heading", () => {
    render(<AdminPanel {...defaultProps} />);
    expect(screen.getByText("Admin Controls")).toBeInTheDocument();
  });

  it("shows freeze button when wallet is active", () => {
    render(<AdminPanel {...defaultProps} />);
    expect(screen.getByText("Freeze Wallet")).toBeInTheDocument();
  });

  it("shows unfreeze button when wallet is frozen", () => {
    render(<AdminPanel {...defaultProps} status="frozen" />);
    expect(screen.getByText("Unfreeze Wallet")).toBeInTheDocument();
  });

  it("calls freeze on button click", async () => {
    const mockFreeze = vi.fn(async () => {});
    render(<AdminPanel {...defaultProps} freeze={mockFreeze} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Freeze Wallet"));
    expect(mockFreeze).toHaveBeenCalledOnce();
  });

  it("calls resetDaily on button click", async () => {
    const mockReset = vi.fn(async () => {});
    render(<AdminPanel {...defaultProps} resetDaily={mockReset} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Reset Daily"));
    expect(mockReset).toHaveBeenCalledOnce();
  });

  it("requires confirmation for sweep", async () => {
    render(<AdminPanel {...defaultProps} />);
    const user = userEvent.setup();

    // Initially shows sweep button
    await user.click(screen.getByText("Sweep All Funds"));
    // Now shows confirmation
    expect(screen.getByText(/Sweep all funds/)).toBeInTheDocument();
    expect(screen.getByText("Confirm Sweep")).toBeInTheDocument();
  });

  it("calls sweep after confirmation", async () => {
    const mockSweep = vi.fn(async () => {});
    render(<AdminPanel {...defaultProps} sweep={mockSweep} />);
    const user = userEvent.setup();

    await user.click(screen.getByText("Sweep All Funds"));
    await user.click(screen.getByText("Confirm Sweep"));
    expect(mockSweep).toHaveBeenCalledOnce();
  });

  it("requires confirmation for revoke", async () => {
    render(<AdminPanel {...defaultProps} />);
    const user = userEvent.setup();

    await user.click(screen.getByText("Revoke Access"));
    expect(screen.getByText(/Revoke owner access/)).toBeInTheDocument();
    expect(screen.getByText("Confirm Revoke")).toBeInTheDocument();
  });

  it("disables all buttons when submitting", () => {
    render(<AdminPanel {...defaultProps} isSubmitting />);
    expect(screen.getByText("Submitting...")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    buttons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
  });

  it("shows error message", () => {
    render(<AdminPanel {...defaultProps} error="Admin auth failed" />);
    expect(screen.getByText("Admin auth failed")).toBeInTheDocument();
  });
});
