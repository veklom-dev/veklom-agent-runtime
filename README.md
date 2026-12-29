<div align="center">
  <img src="./assets/veklom-logo.svg" alt="VEKLOM" width="240">

  # Veklom Agent Authority Runtime

  ### Exact F-distribution anomaly detection, SHA-256 hash-chained audit logging, and SSRF-safe alerting.

  **A VEKLOM Technology Product**

  [Website](https://veklom.com/) |
  [Capabilities](#04-capabilities--maturity) |
  [Architecture](#05-system-architecture--trust-boundaries) |
  [Security](#10-security--privacy) |
  [Licensing](#11-intellectual-property--licensing) |
  [Manifest](./veklom.yaml)
</div>

> **Engineering Evidence Baseline:** See [`docs/ENGINEERING_EVIDENCE_BASELINE.md`](./docs/ENGINEERING_EVIDENCE_BASELINE.md) for scoped test conditions, live HTTP x402 verification steps, raw artifact digests, and the 6 remaining external validation gates.

---

## 01. Corporate & Product Identity

| Field | Value |
|---|---|
| Legal Entity | Veklom Inc. |
| Jurisdiction | Canada (Ontario) |
| Corporate Statute | Canada Business Corporations Act (CBCA) |
| Product | Veklom Agent Authority Runtime |
| Product ID | `VKLM-AAR-001` |
| Division | Governed Execution & Autonomy |
| Repository Type | Source |
| Product Version | `0.0.0` |
| Documentation Version | `1.0.0-draft` |
| Development Status | `EXPERIMENTAL` |
| Verification Status | `PENDING` (dependencies not yet installed; build/lint/tests pending) |
| Ownership Status | `PENDING_VERIFICATION` |
| License | See [LICENSE](./LICENSE) (`PENDING_REVIEW`) |
| Maintainer | `anthony@veklom.com` |
| Last Reviewed | `2026-12-28` |

Corporate identity verification:
- Legal name: Veklom Inc.
- Incorporation number: CBCA `#1846466-9`
- Corporate record reference: `Corporations Canada`
- Verification date: `2026-12-28`

*Corporate identity does not establish ownership of every asset contained in this repository.*

---

## 02. Executive Overview

### What is Veklom Agent Authority Runtime?

Veklom Agent Authority Runtime is an Express/TypeScript control plane and React 19 operator dashboard for monitoring autonomous agent workers, evaluating live KPI telemetry with an exact F-distribution variance test, logging events into a SHA-256 hash-chained audit ledger, and dispatching SSRF-protected outbound webhook alerts. All previously seeded mock telemetry histories, static carbon baselines, and internal mock webhook receivers have been removed. It is a separate product from **Triad by Veklom** (`veklom-dev/triad-by-veklom`) and is currently in `EXPERIMENTAL` status with `PENDING` verification.

### Who is it for?
- Developers building governed autonomous agent control planes
- Enterprise evaluators reviewing F-test anomaly detection, hash-chained audit logging, and webhook SSRF guards

### Who is it not for?
- Production workloads without configured `FACTORY_API_KEY`, verified build/tests, and independent security review

---

## 03. Problem, Solution & Differentiation

| Capability | VEKLOM Approach | Evidence |
|---|---|---|
| Variance Anomaly Detection | Exact F-distribution upper-tail p-value and critical value computation (`server/stats.ts`) using Lanczos log-gamma and Lentz continued fraction | `PENDING` |
| Tamper-Evident Audit Log | Sequential SHA-256 hash-chained ledger (`server/ledgerCrypto.ts`) linking each record via `prevHash` | `PENDING` |
| SSRF-Safe Alerting | Outbound webhook validation (`server/security.ts`) blocking loopback, private, link-local, and metadata IPs plus DNS resolution checks | `PENDING` |
| Zero-Mock Telemetry | Seeded histories, static carbon baselines, random progress, and internal mock webhook receiver removed | `PENDING` |

*No competitive superiority is implied without documented comparative testing.*

---

## 04. Capabilities & Maturity

| ID | Capability | Status | Evidence |
|---|---|---|---|
| `VKLM-AAR-001` | Exact F-Distribution Variance Anomaly Detection (`server/stats.ts`) | `IMPLEMENTED` | `PENDING` |
| `VKLM-AAR-002` | SHA-256 Hash-Chained Audit Ledger (`server/ledgerCrypto.ts`) | `IMPLEMENTED` | `PENDING` |
| `VKLM-AAR-003` | SSRF-Safe Outbound Webhook Dispatcher (`server/security.ts`) | `IMPLEMENTED` | `PENDING` |
| `VKLM-AAR-004` | Autonomous Worker Heartbeat & Job Queue (`server/autonomyEngine.ts`) | `IMPLEMENTED` | `PENDING` |
| `VKLM-AAR-005` | Live Carbon Intensity Scheduling (`ELECTRICITY_MAPS_API_KEY`) | `EXPERIMENTAL` | `PENDING` |

*A `VERIFIED` designation reflects documented reproducible evidence within the stated scope and does not imply independent certification or production readiness.*

---

## 05. System Architecture & Trust Boundaries

- **Public Read Surfaces:** `GET /api/health`, `GET /api/autonomy/state`, `GET /api/jobs`, `GET /api/webhook-logs`
- **Authenticated Ingestion Surfaces (`x-factory-key` / `Bearer FACTORY_API_KEY`):** `POST /api/ingest/telemetry`, `POST /api/ingest/heartbeat`, `POST /api/ingest/event`, `POST /api/ingest/job`, `POST /api/jobs/claim`, `POST /api/jobs/:jobId/complete`, `POST /api/jobs/:jobId/fail`
- **Optional External Integrations:** `@google/genai` (requires `GEMINI_API_KEY`), Electricity Maps API (requires `ELECTRICITY_MAPS_API_KEY`), Firebase (optional sync)
- **Trust Boundary Documentation:** See [security_spec.md](./security_spec.md)

---

## 06. Product Boundaries & Limitations

| ID | Limitation | Impact | Mitigation |
|---|---|---|---|
| `VKLM-LIM-001` | `node_modules` not yet installed; lint/build/tests not yet run | Compilation and runtime behavior unverified | Run `npm install`, `npm run lint`, and `npm run build` |
| `VKLM-LIM-002` | Carbon intensity regions report `unavailable` without `ELECTRICITY_MAPS_API_KEY` | No live carbon readings by default | Configure `ELECTRICITY_MAPS_API_KEY` |
| `VKLM-LIM-003` | `src/components/GridSimulator.tsx` remains in the repo | Client-side route simulation component still present | Review and remove or isolate if required |

---

## 07. System Requirements

| Requirement | Specification |
|---|---|
| Operating System | Windows, Linux, or macOS |
| Runtime | Node.js (Express + Vite 6 + TypeScript 5.8) |
| Storage | In-memory runtime state (optional Firebase sync) |

---

## 08. Installation & Downloads

```bash
# Install dependencies (not yet verified in this workspace)
npm install

# Type-check and build
npm run lint
npm run build

# Start development server
npm run dev
```

---

## 09. Reproducibility & Evidence

1. Source revision: `github.com/veklom-dev/veklom-agent-runtime`.
2. Automated CI: **PENDING** (no workflow configured yet).
3. Independent third-party verification: **PENDING**.

---

## 10. Security & Privacy

- Security invariants & threat payloads: [security_spec.md](./security_spec.md)
- Vulnerability disclosure: `security@veklom.com` (private coordinated disclosure)
- Privacy: References to **PIPEDA** and **Quebec Law 25** are design considerations and do not constitute proof of compliance.

---

## 11. Intellectual Property & Licensing

Veklom Inc. identifies this repository as part of its technology portfolio. No patent protection or patent grant is implied unless explicitly documented. Repository licensing is governed by `LICENSE` (`PENDING_REVIEW`). Commercial licensing inquiries: `legal@veklom.com` / `anthony@veklom.com`.

---

## 14. Machine & AI Discovery

- Manifest: [veklom.yaml](./veklom.yaml)
- Product ID: `VKLM-AAR-001`
- Discovery boundaries: Public discovery metadata never grants execution authority, private source access, or permission to bypass authentication.

---

## 17. Roadmap

- **Released:** None yet
- **In Progress:** Mock/falsified path removal, VGS-004 manifest & README alignment, Cloudflare deployment (`veklom-dev/veklom-agent-runtime`)
- **Planned:** `npm install` + lint/build verification, automated VGS-004 JSON Schema validation gate

---

## 19. Federal Incorporation Disclaimer & Legal Notices

Veklom Inc. is incorporated under the Canada Business Corporations Act (CBCA). Federal incorporation does not constitute Government of Canada endorsement, regulatory certification, approval of software or security claims, patent protection, trademark registration, automatic intellectual property transfer, or a guarantee of technical or commercial performance.

Copyright © 2026 Veklom Inc. All rights reserved except as expressly permitted by applicable licenses.

---

<div align="center">
  **VEKLOM**  
  *Where Cloud Meets Its Private Side.*  
  Canadian Technology · Governed Execution · Sovereign Infrastructure  
  https://veklom.com · Standard: VGS-004 (`1.0.0-draft`) · Last Reviewed: `2026-12-28`
</div>
