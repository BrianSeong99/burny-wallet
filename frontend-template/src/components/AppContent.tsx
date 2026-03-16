import { useMiden } from "@miden-sdk/react";
import { WalletMultiButton } from "@miden-sdk/miden-wallet-adapter";
import midenLogo from "@/assets/miden.svg";
import { BurnyApp } from "@/components/BurnyApp";
import "./AppContent.css";

export function AppContent() {
  const { isReady, isInitializing, error } = useMiden();

  if (error) {
    return (
      <div className="loading">
        <p>Failed to initialize Miden client</p>
        <p className="error">{error.message}</p>
      </div>
    );
  }

  if (isInitializing || !isReady) {
    return <div className="loading">Initializing Miden client...</div>;
  }

  return (
    <>
      <div>
        <a href="https://docs.miden.io" target="_blank" rel="noreferrer">
          <img src={midenLogo} className="logo miden" alt="Miden logo" />
        </a>
      </div>
      <h1>Burny &mdash; Corporate Cards</h1>
      <div className="wallet-section">
        <WalletMultiButton />
      </div>
      <BurnyApp />
    </>
  );
}
