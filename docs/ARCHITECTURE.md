# Architecture

- **Backend Control Plane (`server.ts`, `server/autonomyEngine.ts`):** Express HTTP server exposing read endpoints (`/api/health`, `/api/autonomy/state`, `/api/jobs`, `/api/webhook-logs`) and `FACTORY_API_KEY`-gated ingestion endpoints.
- **Exact F-Test Engine (`server/stats.ts`):** Computes exact upper-tail p-values and critical values for variance anomaly detection.
- **Hash-Chained Audit Ledger (`server/ledgerCrypto.ts`):** Sequential SHA-256 `prevHash` ledger with `verifyLedgerChain()`.
- **SSRF & Auth Guards (`server/security.ts`):** Constant-time API key comparison and outbound webhook IP/DNS validation.
- **Operator Dashboard (`src/`):** React 19 + Vite 6 + Tailwind CSS 4 frontend.
