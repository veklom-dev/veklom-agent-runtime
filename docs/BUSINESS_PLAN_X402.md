# VEKLOM Native-State Governance Overlay — Business Plan & x402 Fair-Usage Model

> **Standard:** `veklom.x402.fair_usage.v1` + `veklom.native_state_governance.v1`  
> **Entity:** Veklom Inc. (Federal CBCA Corporation, Canada)  
> **Languages:** `en-CA` (Canadian English) & `fr-CA` (Québécois / OQLF)  
> **Classification:** Engineering Evidence Baseline (`VERIFIED_LOCAL` — see [`ENGINEERING_EVIDENCE_BASELINE.md`](./ENGINEERING_EVIDENCE_BASELINE.md)); not an independent third-party certification.

---

## 1. Why This Is a No-Brainer ("Clamp, Don't Replace")

**Positioning Proposition:** *VEKLOM is developing a portable governance layer that separates what an AI agent wants to do from what it is authorized to execute, while recording verifiable evidence of consequential actions — enforcing `Discoverable ≠ Authorized ≠ Executed ≠ Verified`.*

Every team deploying AI agents today hits the same three walls:
1. **Slow, expensive loops:** Full-AXTree/vision LLM agent steps averaged **8.7 seconds** and **73.6% CPU** per step in our offline MiniWoB++ baseline (plus recurring API token spend).
2. **Ambient authority & tested UI-substitution vectors:** Unbound clicks and tool calls risk executing against DOM Node Spoofing, BID Hijacking, Shadow DOM Occlusion, and Transparent Visual Overlays — our 4 tested UI-substitution scenarios blocked (`8/8` probes) via state verification and fail-closed controls (not a universal immunity claim against all possible browser attacks).
3. **Bill shock & rip-and-replace friction:** Security vendors charge per-seat retainers before a customer sees value—and force rewrites.

### Measured Reality (16-Task Offline MiniWoB++ Evaluation — HP ProBook 440 G8, 8 Logical CPUs, 16.9 GB RAM)

| Metric | Baseline (Full AXTree + Ollama `qwen3.5:4b`) | VEKLOM Approach B (CDP Delta + `RCPT-1316..1319` + `1425/1428`) | VEKLOM Approach C (Hybrid + `CDP_CLIPPED_ROI`) |
|---|---:|---:|---:|
| Task Completion (16 real MiniWoB++ tasks) | `11/16 (68.75%)` | **`16/16 (100.0%)`** | **`16/16 (100.0%)`** |
| Observation Latency (`L_obs`) | `11.47 ms` | **`4.00 ms`** | **`5.30 ms`** |
| End-to-End Latency (`L_e2e`) | `8,735.74 ms` | **`36.62 ms` (`238.55×` in this test)** | **`42.68 ms` (`204.68×` in this test)** |
| Host CPU Utilization | `73.62%` | **`1.34%`** | **`1.49%`** |
| Tested UI-Substitution Scenarios (`R_stale`, 4 vectors) | `N/A` | **`100.0% (8/8 blocked)`** | **`100.0% (8/8 blocked)`** |
| Tier-1 MiniWoB++ v5 | `4/5 (80.0%) / 82.14 s` | **`5/5 (100.0%) / 22.25 s` (`0` LLM calls)** | — |

*Scope note: In VEKLOM's reported 16-task offline MiniWoB++ evaluation, its deterministic CDP-based approach achieved `36.62 ms` average end-to-end execution versus `8,735.74 ms` for the specified AXTree/Ollama baseline (`238.55×` under those test conditions). This is not a general-purpose speed guarantee across arbitrary websites or external benchmarks.*

### Day-1 ROI Math (Conservative)
- A team running **50,000 agent actions/month** through cloud multimodal retries (`~$0.002–$0.01/step` wasted) burns **`$100–$500/month`** in avoidable tokens alone.
- With VEKLOM x402 Fair-Usage: first `10,000` actions are **`$0.00`**, next `40,000` deterministic actions cost **`$4.00`** (`40,000 × $0.0001`), **every blocked attack costs `$0.00`**, and total monthly metered spend **cannot exceed `$49.00`** (`$0.00` thereafter).
- **Pricing Rate vs. Auto-Cap Clarity (Zero Confusion):**
  - **Deterministic cartridge rate (`$0.0001`/action):** `40,000` paid actions = **`$4.00`**. Hits the `$49.00/mo` Auto-Cap at `490,000` paid + `10,000` free = **`500,000` actions/mo**.
  - **Hybrid CDP + ROI rate (`$0.0005`/action):** `40,000` paid actions = **`$20.00`**. Hits the `$49.00/mo` Auto-Cap at `98,000` paid + `10,000` free = **`108,000` actions/mo**.
  - **Combined `$49.00/mo` Auto-Cap:** Shared monthly ceiling across **both** rates combined (`$0.00` per additional action for the remainder of the UTC month).
- **Net result:** pays for itself in the first afternoon—even before counting prevented fraud or audit-prep hours saved.

---

## 2. Transparent x402 Fair-Usage & Hybrid Fiat Pricing

**Canonical x402 Settlement Address:** `0x3a74772e925b54F7dAD7FD95c9Ba30825033f970` (`veklom.base.eth`)  
**Networks:** Default **`TESTNET`** (`eip155:84532` Base Sepolia USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`); **`LIVE_MAINNET`** (`eip155:8453` Base Mainnet USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) requires explicit opt-in (`allowMainnet: true`).

| Tier | Price (USD / CAD est.) | Included / Unit Rate | Built-In Customer Protections |
|---|---:|---|---|
| **Sovereign Free** | **`$0 / mo`** | `10,000` governed actions/mo | Full `RCPT-1425/1428`, all 5 zero-dep SDKs, local sidecar, zero card required |
| **x402 Fair-Usage PAYG** | **`$0.0001`** deterministic · **`$0.0005`** hybrid ROI | Metered per **allowed** action only | **Attack Immunity (`$0.00` on blocked/stale/E-Stop/failed)** + **`$49/mo` Auto-Cap** + hard per-agent ceiling (`HTTP 423`) |
| **Pro Team** | **`$49 / seat / mo`** or **`$199 / mo`** (up to 10 agents) *(~$68 / $275 CAD)* | Unlimited local + hosted receipts | Hosted Merkle/SCITT anchors, Sentinel/Splunk CEF SIEM, Quebec Law 25 / PIPEDA / EU AI Act Art. 14 export templates |
| **Sovereign Enterprise** | **`$1,500–$5,000 / mo`** *(annual SLA)* | Air-gapped / VPC appliance | Windows, Linux, Azure Container Apps, NVIDIA NIM sidecars, custom cartridge packs, dedicated onboarding |

> *Bilingual note (`fr-CA` / OQLF):* Offre **Immunité aux attaques** (0,00 $ pour toute action bloquée, expirée ou arrêtée par arrêt d’urgence HTTP 423), **plafond automatique de 49 $/mois** (protection contre les factures surprises), et conformité axée sur la *souveraineté des données* (*Loi 25*, *journal d’audit*).

---

## 3. Universal Zero-Code Overlay Distribution Matrix

One canonical schema (`veklom.native_state_governance.v1`) sitting **on top of or beside** existing tooling:

| Category | Supported Platforms / Targets | Artifact in `overlay/` |
|---|---|---|
| **Operating Systems** | Windows Native, Linux Native, Apple macOS, Chromebook (ChromeOS / Crostini) | `install/veklom-overlay.{ps1,sh}`, `install/veklom-overlay-macos.sh` |
| **Cloud & Edge** | Azure Native (Container Apps + Sentinel CEF), Docker / OCI, Cloudflare Workers, GitHub Actions | `deploy/azure/veklom-overlay.bicep`, `deploy/docker/`, `deploy/cloudflare/worker.mjs`, `deploy/github-actions/` |
| **Protocols & Standards** | OpenAPI 3.1, MCP (JSON-RPC 2.0), WebMCP (`navigator.modelContext`), x402 v2 | `specs/openapi-3.1.yaml`, `adapters/webmcp/veklom-webmcp.js`, `modular-command-factory` MCP |
| **Browsers, IDEs & Workspace** | Chrome, Edge, Brave, Arc, Chromebook, Firefox (MV3); VS Code, Visual Studio 2022, Cursor, Antigravity; Google Apps Script | `adapters/extension/`, `adapters/vscode/`, `adapters/google-apps-script/` |
| **Language SDKs (0 External Deps)** | TypeScript/JS (Node 20+), Python 3.9+, Go 1.21+, Rust 2021, Swift 5.9+ (Apple) | `sdk/{ts,python,go,rust,swift}/` |
| **AI Providers & Frameworks** | OpenAI, Anthropic, xAI Grok, NVIDIA NIM, Google Gemini, Apple/Ollama Local, LangChain/CrewAI/AutoGen/Vercel AI SDK | `providers/adapters.mjs` |

---

## 4. Go-To-Market Flywheel (30 / 60 / 90 Days)
1. **Days 1–30 (Zero-Friction Adoption):** Ship reproducible zero-dep SDKs + MV3 extension + VS Code MCP config with `10,000` free actions/mo and live `GET /v1/x402/pricing` discovery (`TESTNET` safe by default). Target indie builders and security engineers tired of fragile LLM browser loops.
2. **Days 31–60 (x402 Agentic Economy):** Enable verified opt-in `LIVE_MAINNET` Base USDC settlement with Attack Immunity badge + `$49/mo` Auto-Cap; publish reproducible `repro.ps1`/`repro.sh` benchmark challenge.
3. **Days 61–90 (Enterprise Expansion):** Convert Pro Team & Azure/NVIDIA/Windows enterprise pilots using Sentinel CEF feeds, Quebec Law 25 / PIPEDA bilingual packs, and on-prem appliance licenses.

---

## 5. Honest Evidence Boundaries & Six Open External Gates
- **Completed Locally (`VERIFIED_LOCAL`):** 16-task offline MiniWoB++ evaluation (`36.62 ms` vs `8,735.74 ms`, `238.55×` under those specified test conditions), `8/8` probes blocked across the 4 tested UI-substitution scenarios, `5/5` Tier-1 v5 (`0` LLM calls), `9` directly intertwined repos, zero-dependency SDKs tested locally + live loopback HTTP socket x402 integration tests, and deterministic packaging + `SBOM.cdx.json` + `SHA256SUMS.txt`.
- **Six Remaining Non-Administrative External Validation Gates:**
  1. **Independent third-party security testing / penetration audit.**
  2. **External benchmark validation** (`WorkArena`/`WebArena` remain `EXTERNAL_ENV_NOT_INSTALLED`; DXGI/`dxcam` `dxgi_dxcam_installed: false`).
  3. **Cross-platform execution evidence** (including completed green Apple macOS/Swift `swift test` CI and resolving `agent-in-a-box` `windows-msix-release.yml` Tauri WebView2 installer bundling failure).
  4. **Live production x402 billing & settlement verification** on Base Mainnet (`eip155:8453`) with an independent facilitator and multi-signer wallet custody.
  5. **Real external customer production deployment evidence.**
  6. **Closure & verification of open security holds** (`HOLD_SECRET_ROTATION_OPEN`, e.g., Google Cloud Console restrictions on tracked `firebase-applet-config.json` files and `skies-by-veklom` prior-history key rotation sign-off).
