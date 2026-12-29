# VEKLOM Engineering Evidence Baseline

> **Document Classification:** Engineering Evidence Baseline (`VERIFIED_LOCAL` + Scoped GitHub Actions CI) — **Not an Independent Third-Party Certification, Security Audit, or Legal Opinion**  
> **Entity:** Veklom Inc. (Federal CBCA Corporation, Canada, `#1846466-9`)  
> **Repository:** `https://github.com/veklom-dev/veklom-agent-runtime`  
> **Canonical Schemas:** `veklom.native_state_governance.v1` · `veklom.x402.fair_usage.v1`

---

## 1. Defensible Positioning Proposition

> **VEKLOM is developing a portable governance layer that separates what an AI agent wants to do from what it is authorized to execute, while recording verifiable evidence of consequential actions — enforcing `Discoverable ≠ Authorized ≠ Executed ≠ Verified`.**

Every claim in this repository is bounded to the exact test conditions, hardware, software versions, and runner outputs recorded below. Unverified external milestones are listed explicitly as open gates rather than assumed complete.

---

## 2. Scoped Technical Claims (Exact Test Conditions)

### 2.1 Browser Evaluation Benchmark (MiniWoB++ Offline)
- **Defensible Statement:** *In VEKLOM's reported 16-task offline MiniWoB++ evaluation (HP ProBook 440 G8, 8 logical CPUs, 16.9 GB RAM, offline), its deterministic CDP-based approach achieved `36.62 ms` average end-to-end execution versus `8,735.74 ms` for the specified AXTree/Ollama (`qwen3.5:4b`) baseline, representing a `238.55×` improvement under those test conditions.*
- **Boundary:** This is **not** a general-purpose speed guarantee across arbitrary websites, cloud-hosted multimodal models, or external browser benchmarks. `WorkArena` (`T-01..T-17`) and `WebArena` (`T-18..T-34`) remain `EXTERNAL_ENV_NOT_INSTALLED`. DXGI/`dxcam` native capture is not installed on the test host (`dxgi_dxcam_installed: false`); hybrid Approach C (`42.68 ms`, `204.68×` under those same test conditions) uses `CDP_CLIPPED_ROI`.

### 2.2 Adversarial UI-Substitution Scope
- **Defensible Statement:** *VEKLOM's reported adversarial tests demonstrate prevention of the 4 tested UI-substitution scenarios (**DOM Node Spoofing**, **BID Hijacking**, **Shadow DOM Occlusion**, and **Transparent Visual Overlay**; `8/8` probes across Approaches B & C) through state verification and fail-closed controls.*
- **Boundary:** Passing these 4 tested scenarios does **not** prove immunity against all possible UI, browser-engine, extension, or OS-level attacks.

### 2.3 x402 Fair-Usage Billing & Settlement Scope
- **Defensible Statement:** *VEKLOM's `X402FairUsageMeter` enforces the free allowance (`10,000` governed actions/month), Attack Immunity (`$0.00` on blocked/stale/E-Stop/failed actions), combined monthly Auto-Cap (`$49.00` / `49,000,000` micro-USDC), single-use `paymentProof` replay defense (`HTTP 409`), failed-payment rollback (`HTTP 402`), per-agent spend ceiling (`HTTP 423`), and `LIVE_MAINNET` lock (`HTTP 423` unless `allowMainnet: true`) in both unit tests and live loopback HTTP socket integration tests (`src/x402HttpIntegration.test.ts`).*
- **Boundary:** All testing defaults to `TESTNET` (`eip155:84532` Base Sepolia USDC). Live commercial billing on Base Mainnet (`eip155:8453`) with an independent x402 facilitator and multi-signer wallet custody has **not** yet been activated or externally audited.

### 2.4 Reproducible Packaging & SBOM Integrity
- **Artifact:** `overlay/repro/SHA256SUMS.txt` (`SHA-256: b3a5f131b9fb3e818589629b0b321ba5395089fc4fbe15fd4c7038ad341fdc2e`)
- **SBOM:** `overlay/repro/SBOM.cdx.json` (`SHA-256: 32b5299b79450763dbe8a0b9969dfe726c2b1702f0fe7d0ebaf9d00a00529906`)
- **Boundary:** Hash verification and bit-exact package rebuilds confirm artifact integrity and reproducibility — they do **not** constitute a security certification or vulnerability audit.

---

## 3. Six Remaining Non-Administrative External Validation Gates

Progress past this Engineering Evidence Baseline requires completing all six independent gates below:

1. **Independent third-party security testing / penetration audit** (red-teaming governance gates, billing paths, and SDKs).
2. **External benchmark validation** (`WorkArena`, `WebArena`, and independent reproduction on non-VEKLOM hardware).
3. **Cross-platform execution evidence** (including a completed green Apple macOS/Swift `swift test` CI job and resolving the `agent-in-a-box` `windows-msix-release.yml` Tauri WebView2 installer bundling failure — note `verify-and-falsify.yml` and `vgs-004-validate.yml` pass independently on `agent-in-a-box`).
4. **Live production x402 billing & settlement verification** on Base Mainnet (`eip155:8453`) with an independent facilitator and multi-signer wallet custody.
5. **Real external customer production deployment evidence** (operational SLA, latency, and incident metrics from third-party adopters).
6. **Closure & verification of open security holds** (`HOLD_SECRET_ROTATION_OPEN`, including Google Cloud Console HTTP-referrer/API restrictions on tracked `firebase-applet-config.json` files and final sign-off on prior-history key rotation in `skies-by-veklom`).

---

## 4. 60-Second Independent Evaluator Verification Guide

An external evaluator can clone and independently verify all local tests, live HTTP billing socket enforcement, and deterministic package checksums:

```bash
git clone https://github.com/veklom-dev/veklom-agent-runtime.git
cd veklom-agent-runtime

# 1. Install dependencies and run unit + adversarial + live HTTP socket x402 tests
npm install --no-audit --no-fund
npx tsx --test src/x402FairUsage.test.ts src/x402FairUsage.adversarial.test.ts src/x402HttpIntegration.test.ts src/nativeStateAuthorityGate.test.ts src/isoProofreadingStigmergy.test.ts
npm run lint

# 2. Verify zero-dependency SDKs (TS, Python, Go, Rust) and deterministic package rebuild
node --test overlay/sdk/ts/veklomNativeState.test.mjs overlay/providers/adapters.test.mjs
python3 -m unittest discover -s overlay/sdk/python -v
(cd overlay/sdk/go && go test -v ./...)
(cd overlay/sdk/rust && cargo test --offline)
python3 overlay/repro/build_repro_packages.py --verify
(cd overlay && sha256sum -c repro/SHA256SUMS.txt)
```

### Reference GitHub Actions Workflows
- **3-OS Acceptance (`veklom-agent-runtime`):** `.github/workflows/external-release-acceptance.yml`
  - Run [`52579797036`](https://github.com/veklom-dev/veklom-agent-runtime/actions/runs/52579797036) (`v1.2.0`): `ubuntu-latest` **success**, `windows-latest` **success**, `macos-latest` **cancelled** (runner queue wait).
  - Run [`52595123539`](https://github.com/veklom-dev/veklom-agent-runtime/actions/runs/52595123539) (`v1.3.0`): `ubuntu-latest` **success**, `windows-latest` **success**, `macos-latest` **queued**.
  - Updated in `v1.3.1` to run `src/x402HttpIntegration.test.ts` and `src/isoProofreadingStigmergy.test.ts`, and target `macos-15` for Swift CI.
