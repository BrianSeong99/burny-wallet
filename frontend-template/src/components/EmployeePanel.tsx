import { useState } from "react";
import { formatAssetAmount } from "@miden-sdk/react";
import type { BurnyConfig, WalletStatus } from "@/types/burny";
import "./EmployeePanel.css";

interface EmployeePanelProps {
  config: BurnyConfig | null;
  status: WalletStatus | null;
  balance: bigint;
  dailyRemaining: bigint | null;
  totalRemaining: bigint | null;
  spend: (amount: bigint, recipientAddress: string) => Promise<void>;
  isSubmitting: boolean;
  isWaiting: boolean;
  error: string | null;
}

export function EmployeePanel({
  config,
  status,
  balance,
  dailyRemaining,
  totalRemaining,
  spend,
  isSubmitting,
  isWaiting,
  error,
}: EmployeePanelProps) {
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");

  const busy = isSubmitting || isWaiting;
  const statusLabel = isSubmitting ? "Submitting..." : isWaiting ? "Waiting for network..." : "";
  const canSpend = status === "active";

  const parseBigInt = (val: string): bigint | null => {
    try {
      const num = parseFloat(val);
      if (isNaN(num) || num <= 0) return null;
      return BigInt(Math.round(num * 1e8));
    } catch {
      return null;
    }
  };

  const parsedAmount = parseBigInt(amount);

  // Validation
  let validationError: string | null = null;
  if (parsedAmount && config) {
    if (parsedAmount > config.perTxLimit) {
      validationError = `Exceeds per-tx limit (${formatAssetAmount(config.perTxLimit, 8)})`;
    } else if (dailyRemaining !== null && parsedAmount > dailyRemaining) {
      validationError = `Exceeds daily remaining (${formatAssetAmount(dailyRemaining, 8)})`;
    } else if (totalRemaining !== null && parsedAmount > totalRemaining) {
      validationError = `Exceeds total remaining (${formatAssetAmount(totalRemaining, 8)})`;
    } else if (parsedAmount > balance) {
      validationError = "Exceeds wallet balance";
    }
  }

  const canSubmit = canSpend && !busy && !!parsedAmount && !!recipient.trim() && !validationError;

  return (
    <div className="employee-panel">
      <h3>Spend</h3>
      {statusLabel && <p className="status-msg">{statusLabel}</p>}
      {error && <p className="error">{error}</p>}

      {!canSpend && status && (
        <p className="warning">
          Wallet is {status}. Spending is disabled.
        </p>
      )}

      <div className="budget-summary">
        <div className="budget-item">
          <span className="budget-label">Balance</span>
          <span className="budget-value">{formatAssetAmount(balance, 8)}</span>
        </div>
        {config && (
          <div className="budget-item">
            <span className="budget-label">Per-tx max</span>
            <span className="budget-value">{formatAssetAmount(config.perTxLimit, 8)}</span>
          </div>
        )}
        {dailyRemaining !== null && (
          <div className="budget-item">
            <span className="budget-label">Daily remaining</span>
            <span className="budget-value">{formatAssetAmount(dailyRemaining, 8)}</span>
          </div>
        )}
        {totalRemaining !== null && (
          <div className="budget-item">
            <span className="budget-label">Total remaining</span>
            <span className="budget-value">{formatAssetAmount(totalRemaining, 8)}</span>
          </div>
        )}
      </div>

      <div className="spend-form">
        <input
          type="text"
          placeholder="Recipient address (bech32)"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          disabled={busy || !canSpend}
        />
        <input
          type="text"
          placeholder="Amount (tokens)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={busy || !canSpend}
        />
        {validationError && <p className="validation-error">{validationError}</p>}
        <button
          onClick={() => {
            if (canSubmit && parsedAmount) {
              spend(parsedAmount, recipient.trim());
              setAmount("");
              setRecipient("");
            }
          }}
          disabled={!canSubmit}
        >
          Send Payment
        </button>
      </div>
    </div>
  );
}
