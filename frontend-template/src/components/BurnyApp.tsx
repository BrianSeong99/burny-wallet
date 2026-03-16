import { useState } from "react";
import { useBurnyWallet } from "@/hooks/useBurnyWallet";
import { useBurnyAction } from "@/hooks/useBurnyAction";
import { WalletStatus } from "@/components/WalletStatus";
import { AdminPanel } from "@/components/AdminPanel";
import { EmployeePanel } from "@/components/EmployeePanel";
import { BURNY_WALLET_ADDRESS } from "@/config";
import "./BurnyApp.css";

type Tab = "admin" | "employee";

export function BurnyApp() {
  const [walletAddress, setWalletAddress] = useState(BURNY_WALLET_ADDRESS);
  const [addressInput, setAddressInput] = useState(BURNY_WALLET_ADDRESS);
  const [faucetAddress, setFaucetAddress] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("admin");

  const wallet = useBurnyWallet(walletAddress);
  const actions = useBurnyAction(walletAddress, wallet.refetch);

  const hasAddress = walletAddress.length > 0;

  return (
    <div className="burny-app">
      <div className="address-section">
        <div className="input-row">
          <input
            type="text"
            placeholder="Burny wallet address (bech32)"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            className="address-input"
          />
          <button
            onClick={() => setWalletAddress(addressInput.trim())}
            disabled={!addressInput.trim() || addressInput.trim() === walletAddress}
          >
            Load
          </button>
        </div>
        {activeTab === "admin" && (
          <input
            type="text"
            placeholder="Faucet address (for funding)"
            value={faucetAddress}
            onChange={(e) => setFaucetAddress(e.target.value)}
            className="address-input"
          />
        )}
      </div>

      {hasAddress && (
        <>
          <WalletStatus
            config={wallet.config}
            state={wallet.state}
            owner={wallet.owner}
            status={wallet.status}
            balance={wallet.balance}
            dailyRemaining={wallet.dailyRemaining}
            totalRemaining={wallet.totalRemaining}
          />

          <div className="tab-bar">
            <button
              className={`tab ${activeTab === "admin" ? "active" : ""}`}
              onClick={() => setActiveTab("admin")}
            >
              Admin
            </button>
            <button
              className={`tab ${activeTab === "employee" ? "active" : ""}`}
              onClick={() => setActiveTab("employee")}
            >
              Employee
            </button>
          </div>

          {activeTab === "admin" ? (
            <AdminPanel
              status={wallet.status}
              fund={actions.fund}
              freeze={actions.freeze}
              unfreeze={actions.unfreeze}
              sweep={actions.sweep}
              adjustLimits={actions.adjustLimits}
              resetDaily={actions.resetDaily}
              revoke={actions.revoke}
              assign={actions.assign}
              faucetAddress={faucetAddress}
              isSubmitting={actions.isSubmitting}
              isWaiting={actions.isWaiting}
              error={actions.error}
            />
          ) : (
            <EmployeePanel
              config={wallet.config}
              status={wallet.status}
              balance={wallet.balance}
              dailyRemaining={wallet.dailyRemaining}
              totalRemaining={wallet.totalRemaining}
              spend={actions.spend}
              isSubmitting={actions.isSubmitting}
              isWaiting={actions.isWaiting}
              error={actions.error}
            />
          )}

          {wallet.explorerUrl && (
            <p className="explorer-link">
              <a href={wallet.explorerUrl} target="_blank" rel="noreferrer">
                View on explorer
              </a>
              {wallet.syncHeight && (
                <span className="sync-height"> | Block: {wallet.syncHeight}</span>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
