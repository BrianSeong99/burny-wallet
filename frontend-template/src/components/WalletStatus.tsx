import { formatAssetAmount } from "@miden-sdk/react";
import type { BurnyConfig, BurnyState, BurnyOwner, WalletStatus as WalletStatusType } from "@/types/burny";
import "./WalletStatus.css";

interface WalletStatusProps {
  config: BurnyConfig | null;
  state: BurnyState | null;
  owner: BurnyOwner | null;
  status: WalletStatusType | null;
  balance: bigint;
  dailyRemaining: bigint | null;
  totalRemaining: bigint | null;
}

const STATUS_LABELS: Record<WalletStatusType, string> = {
  active: "Active",
  frozen: "Frozen",
  revoked: "Revoked",
  expired: "Expired",
};

function ProgressBar({ spent, limit, label }: { spent: bigint; limit: bigint; label: string }) {
  const pct = limit > 0n ? Number((spent * 100n) / limit) : 0;
  const remaining = limit > spent ? limit - spent : 0n;
  return (
    <div className="progress-group">
      <div className="progress-label">
        <span>{label}</span>
        <span className="progress-values">
          {formatAssetAmount(remaining, 8)} / {formatAssetAmount(limit, 8)}
        </span>
      </div>
      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
    </div>
  );
}

export function WalletStatus({
  config,
  state,
  owner,
  status,
  balance,
}: WalletStatusProps) {
  if (!config || !state || !status) {
    return <div className="wallet-status loading">Loading wallet...</div>;
  }

  const isRevoked = owner?.ownerPrefix === 0n && owner?.ownerSuffix === 0n;

  return (
    <div className="wallet-status">
      <div className="status-header">
        <h2 className="balance">{formatAssetAmount(balance, 8)} tokens</h2>
        <span className={`status-badge status-${status}`}>
          {STATUS_LABELS[status]}
        </span>
      </div>

      <div className="limits-section">
        <div className="limit-item">
          <span className="limit-label">Per-tx limit</span>
          <span className="limit-value">{formatAssetAmount(config.perTxLimit, 8)}</span>
        </div>
        {state && config && (
          <>
            <ProgressBar
              spent={state.dailySpent}
              limit={config.dailyLimit}
              label="Daily budget"
            />
            <ProgressBar
              spent={state.totalSpent}
              limit={config.totalLimit}
              label="Total budget"
            />
          </>
        )}
      </div>

      <div className="info-section">
        <div className="info-row">
          <span className="info-label">Owner</span>
          <span className="info-value">{isRevoked ? "Revoked" : "Assigned"}</span>
        </div>
        <div className="info-row">
          <span className="info-label">Expires</span>
          <span className="info-value">
            {config.expiryTimestamp > 0n
              ? new Date(Number(config.expiryTimestamp) * 1000).toLocaleDateString()
              : "Never"}
          </span>
        </div>
      </div>
    </div>
  );
}
