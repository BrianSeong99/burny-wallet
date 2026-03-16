import { useState } from "react";
import type { WalletStatus } from "@/types/burny";
import "./AdminPanel.css";

interface AdminPanelProps {
  status: WalletStatus | null;
  fund: (amount: bigint, faucetAddress: string) => Promise<void>;
  freeze: () => Promise<void>;
  unfreeze: () => Promise<void>;
  sweep: () => Promise<void>;
  adjustLimits: (perTx: bigint, daily: bigint, total: bigint) => Promise<void>;
  resetDaily: () => Promise<void>;
  revoke: () => Promise<void>;
  assign: (newOwnerAddress: string) => Promise<void>;
  faucetAddress: string;
  isSubmitting: boolean;
  isWaiting: boolean;
  error: string | null;
}

export function AdminPanel({
  status,
  fund,
  freeze,
  unfreeze,
  sweep,
  adjustLimits,
  resetDaily,
  revoke,
  assign,
  faucetAddress,
  isSubmitting,
  isWaiting,
  error,
}: AdminPanelProps) {
  const [fundAmount, setFundAmount] = useState("");
  const [perTxLimit, setPerTxLimit] = useState("");
  const [dailyLimit, setDailyLimit] = useState("");
  const [totalLimit, setTotalLimit] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [confirmSweep, setConfirmSweep] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const busy = isSubmitting || isWaiting;
  const statusLabel = isSubmitting ? "Submitting..." : isWaiting ? "Waiting for network..." : "";

  const parseBigInt = (val: string): bigint | null => {
    try {
      const num = parseFloat(val);
      if (isNaN(num) || num <= 0) return null;
      return BigInt(Math.round(num * 1e8));
    } catch {
      return null;
    }
  };

  return (
    <div className="admin-panel">
      <h3>Admin Controls</h3>
      {statusLabel && <p className="status-msg">{statusLabel}</p>}
      {error && <p className="error">{error}</p>}

      <div className="admin-section">
        <h4>Fund Wallet</h4>
        <div className="input-row">
          <input
            type="text"
            placeholder="Amount (tokens)"
            value={fundAmount}
            onChange={(e) => setFundAmount(e.target.value)}
            disabled={busy}
          />
          <button
            onClick={() => {
              const amt = parseBigInt(fundAmount);
              if (amt) { fund(amt, faucetAddress); setFundAmount(""); }
            }}
            disabled={busy || !parseBigInt(fundAmount)}
          >
            Fund
          </button>
        </div>
      </div>

      <div className="admin-section">
        <h4>Freeze / Unfreeze</h4>
        <div className="input-row">
          {status === "frozen" ? (
            <button onClick={unfreeze} disabled={busy}>Unfreeze Wallet</button>
          ) : (
            <button onClick={freeze} disabled={busy}>Freeze Wallet</button>
          )}
        </div>
      </div>

      <div className="admin-section">
        <h4>Adjust Limits</h4>
        <div className="input-col">
          <input
            type="text"
            placeholder="Per-tx limit (tokens)"
            value={perTxLimit}
            onChange={(e) => setPerTxLimit(e.target.value)}
            disabled={busy}
          />
          <input
            type="text"
            placeholder="Daily limit (tokens)"
            value={dailyLimit}
            onChange={(e) => setDailyLimit(e.target.value)}
            disabled={busy}
          />
          <input
            type="text"
            placeholder="Total limit (tokens)"
            value={totalLimit}
            onChange={(e) => setTotalLimit(e.target.value)}
            disabled={busy}
          />
          <button
            onClick={() => {
              const ptx = parseBigInt(perTxLimit);
              const d = parseBigInt(dailyLimit);
              const t = parseBigInt(totalLimit);
              if (ptx && d && t) {
                adjustLimits(ptx, d, t);
                setPerTxLimit(""); setDailyLimit(""); setTotalLimit("");
              }
            }}
            disabled={busy || !parseBigInt(perTxLimit) || !parseBigInt(dailyLimit) || !parseBigInt(totalLimit)}
          >
            Update Limits
          </button>
        </div>
      </div>

      <div className="admin-section">
        <h4>Reset Daily Counter</h4>
        <button onClick={resetDaily} disabled={busy}>Reset Daily</button>
      </div>

      <div className="admin-section">
        <h4>Assign Owner</h4>
        <div className="input-row">
          <input
            type="text"
            placeholder="New owner address (bech32)"
            value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)}
            disabled={busy}
          />
          <button
            onClick={() => { if (newOwner.trim()) { assign(newOwner.trim()); setNewOwner(""); } }}
            disabled={busy || !newOwner.trim()}
          >
            Assign
          </button>
        </div>
      </div>

      <div className="admin-section danger-zone">
        <h4>Danger Zone</h4>
        <div className="danger-actions">
          {confirmSweep ? (
            <div className="confirm-row">
              <span>Sweep all funds back to admin?</span>
              <button className="btn-danger" onClick={() => { sweep(); setConfirmSweep(false); }} disabled={busy}>
                Confirm Sweep
              </button>
              <button onClick={() => setConfirmSweep(false)} disabled={busy}>Cancel</button>
            </div>
          ) : (
            <button className="btn-danger" onClick={() => setConfirmSweep(true)} disabled={busy}>
              Sweep All Funds
            </button>
          )}
          {confirmRevoke ? (
            <div className="confirm-row">
              <span>Revoke owner access?</span>
              <button className="btn-danger" onClick={() => { revoke(); setConfirmRevoke(false); }} disabled={busy}>
                Confirm Revoke
              </button>
              <button onClick={() => setConfirmRevoke(false)} disabled={busy}>Cancel</button>
            </div>
          ) : (
            <button className="btn-danger" onClick={() => setConfirmRevoke(true)} disabled={busy}>
              Revoke Access
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
