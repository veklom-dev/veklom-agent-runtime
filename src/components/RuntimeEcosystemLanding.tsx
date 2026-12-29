import React, { useState } from "react";
import {
  VeklomActivityCue,
  VeklomEcosystemHeader,
  VeklomEcosystemSections,
  useVeklomLocale,
} from "../kit/VeklomEcosystemKit";
import { EDGE_API_BASE, getOrCreateMeterKey } from "../kit/veklom-ecosystem-kit.js";

interface RuntimeEcosystemLandingProps {
  onOpenConsole: () => void;
}

const RUNTIME_PRESETS = {
  nominal: {
    labelEn: "Nominal Heartbeat (F = 1.13)",
    labelFr: "Pulsation nominale (F = 1,13)",
    baselineVar: 1.2,
    currentVar: 1.35,
    payload: '{"worker":"worker-yyz-01","latencyMs":14.2,"fRatio":1.125,"egress":"https://api.veklom.com/ready"}',
    attack: false,
  },
  drift: {
    labelEn: "Variance Spike Anomaly (F = 5.40)",
    labelFr: "Anomalie de variance (F = 5,40)",
    baselineVar: 1.2,
    currentVar: 6.48,
    payload: '{"worker":"worker-yyz-02","latencyMs":189.4,"fRatio":5.40,"policy":"QUARANTINE_DRIFT"}',
    attack: false,
  },
  ssrf: {
    labelEn: "SSRF Metadata Probe (423 Immunity)",
    labelFr: "Sonde SSRF métadonnées (Immunité 423)",
    baselineVar: 1.2,
    currentVar: 9.8,
    payload: '{"worker":"rogue-probe","webhookUrl":"http://169.254.169.254/latest/meta-data/iam"}',
    attack: true,
  },
} as const;

export function RuntimeEcosystemLanding({ onOpenConsole }: RuntimeEcosystemLandingProps) {
  const [locale] = useVeklomLocale();
  const isFr = locale === "fr-CA";

  const [preset, setPreset] = useState<keyof typeof RUNTIME_PRESETS>("nominal");
  const [baselineVar, setBaselineVar] = useState<number>(1.2);
  const [currentVar, setCurrentVar] = useState<number>(1.35);
  const [payload, setPayload] = useState<string>(RUNTIME_PRESETS.nominal.payload);
  const [running, setRunning] = useState(false);
  const [cueCondition, setCueCondition] = useState<"present" | "active" | "verified" | "failed">("present");
  const [output, setOutput] = useState<string>(
    isFr
      ? "Prêt. Sélectionnez un profil F-test ou injectez une charge télémétrique pour vérifier le registre SHA-256 sur Cloudflare Edge."
      : "Ready. Select an F-distribution telemetry preset or custom payload to evaluate policy gates and verify SHA-256 receipts on Edge."
  );

  const fStat = Number((currentVar / Math.max(0.01, baselineVar)).toFixed(3));
  const fCrit = 2.18;
  const anomalyDetected = fStat > fCrit;

  const evaluateGate = async (forceAttack?: boolean) => {
    setRunning(true);
    setCueCondition("active");
    const isAttack = forceAttack ?? RUNTIME_PRESETS[preset].attack;
    try {
      const meterKey = getOrCreateMeterKey();
      const res = await fetch(`${EDGE_API_BASE}/api/demo/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meterKey,
          product: "runtime",
          action: isAttack ? "ssrf_egress_probe" : anomalyDetected ? "f_gate_remediate" : "f_gate_allow",
          payload: JSON.stringify({ fStat, fCrit, anomalyDetected, input: payload }),
          attackSimulation: isAttack,
        }),
      });
      const data = await res.json();
      window.dispatchEvent(new CustomEvent("veklom:entitlement", { detail: data }));

      if (res.status === 423) setCueCondition("failed");
      else if (res.ok) setCueCondition("verified");
      else setCueCondition("present");

      setOutput(
        JSON.stringify(
          {
            httpStatus: res.status,
            epistemicState: data.epistemicState,
            fStatistic: fStat,
            fCriticalAlpha05: fCrit,
            gateDecision: isAttack ? "ESTOP_HTTP_423_SSRF_BLOCKED" : anomalyDetected ? "POLICY_THROTTLE_TRIGGERED" : "ALLOW_NOMINAL",
            edgeColo: data.colo,
            payloadSha256: data.payloadSha256,
            receiptDigest: data.receiptDigest,
            meter: data.meter
              ? {
                  freeUsed: data.meter.freeUsed,
                  freeLimit: data.meter.freeLimit,
                  blockedCount: data.meter.blockedCount,
                  billedUsd: data.meter.billedUsd,
                }
              : null,
          },
          null,
          2
        )
      );
    } catch (err) {
      setCueCondition("failed");
      setOutput(err instanceof Error ? err.message : "Runtime gate check failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="vk-scope min-h-screen bg-[#0B1219] text-white">
      <VeklomEcosystemHeader
        activeProduct="runtime"
        productLabel="Agent Runtime"
        primaryCtaHref="#demo"
        primaryCtaLabel={isFr ? "Essayer la démo" : "Try Live Demo"}
      />

      <section id="demo" className="py-12 border-b border-[#1E3345] bg-[#0B1219]">
        <div className="vk-container">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            <div className="lg:col-span-6 space-y-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="vk-badge vk-badge-cyan">
                  {isFr ? "TESTS F EXACT · JOURNAL SHA-256 · ANTI-SSRF" : "EXACT F-TESTS · SHA-256 LEDGER · SSRF GUARD"}
                </span>
                <VeklomActivityCue
                  kind="authority"
                  condition={cueCondition}
                  liveness="healthy"
                  showToken
                  domain="RUNTIME"
                />
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
                {isFr
                  ? "Veklom Agent Runtime — Plan de contrôle autonome à preuve cryptographique"
                  : "Veklom Agent Runtime — Autonomous Authority Gate & Hash-Chained Control Plane"}
              </h1>

              <p className="text-[#CBD5E1] text-base leading-relaxed">
                {isFr
                  ? "Détection d’anomalies par distribution F exacte, politiques de remédiation automatisées, journal d’audit chaîné SHA-256, protection SSRF et compteur d’utilisation équitable x402."
                  : "Exact F-distribution anomaly detection, automated remediation policies, SHA-256 hash-chained audit ledgers, SSRF-safe webhook dispatch, and deterministic x402 fair-usage metering."}
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void evaluateGate()}
                  disabled={running}
                  className="vk-btn vk-btn-primary"
                >
                  {running
                    ? isFr
                      ? "Évaluation Edge..."
                      : "Evaluating Gate..."
                    : isFr
                      ? "Évaluer la porte F-test"
                      : "Evaluate F-Test Authority Gate"}
                </button>
                <button type="button" onClick={onOpenConsole} className="vk-btn">
                  {isFr ? "Ouvrir le poste de contrôle complet →" : "Open Full Runtime Control Hub →"}
                </button>
                <a href="#downloads" className="vk-btn">
                  {isFr ? "Télécharger / CLI" : "Download / CLI"}
                </a>
                <a href="#join" className="vk-btn vk-btn-verified">
                  {isFr ? "S’inscrire et adhérer" : "Sign Up & Join"}
                </a>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <div className="vk-stat-box">
                  <div className="vk-stat-label">{isFr ? "RATIO F CALCULÉ" : "LIVE F-RATIO"}</div>
                  <div className={`vk-stat-val ${anomalyDetected ? "text-[#F59E0B]" : "text-[#10B981]"}`}>
                    {fStat.toFixed(2)}
                  </div>
                </div>
                <div className="vk-stat-box">
                  <div className="vk-stat-label">{isFr ? "SEUIL CRITIQUE" : "F-CRITICAL"}</div>
                  <div className="vk-stat-val text-[#22D3EE]">{fCrit}</div>
                </div>
                <div className="vk-stat-box">
                  <div className="vk-stat-label">{isFr ? "IMMUNITÉ 423" : "423 IMMUNITY"}</div>
                  <div className="vk-stat-val text-[#10B981]">$0.00</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 vk-card space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="vk-kicker" style={{ marginBottom: 0 }}>
                  {isFr ? "DÉMO INTERACTIVE EN DIRECT · RUNTIME.VEKLOM.COM" : "INTERACTIVE LIVE DEMO · RUNTIME.VEKLOM.COM"}
                </div>
                <span className="vk-badge vk-badge-cyan">vgpu.veklom.com/api/demo/execute</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {(Object.keys(RUNTIME_PRESETS) as Array<keyof typeof RUNTIME_PRESETS>).map((key) => {
                  const p = RUNTIME_PRESETS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setPreset(key);
                        setBaselineVar(p.baselineVar);
                        setCurrentVar(p.currentVar);
                        setPayload(p.payload);
                      }}
                      className={`vk-btn ${preset === key ? "vk-btn-primary" : ""}`}
                      style={{ padding: "5px 10px", fontSize: "11.5px" }}
                    >
                      {isFr ? p.labelFr : p.labelEn}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="vk-stat-label block mb-1">
                    {isFr ? "Variance de base (s²₀)" : "Baseline Variance (s²₀)"}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={baselineVar}
                    onChange={(e) => setBaselineVar(Number(e.target.value) || 0.1)}
                    className="vk-input"
                  />
                </div>
                <div>
                  <label className="vk-stat-label block mb-1">
                    {isFr ? "Variance observée (s²₁)" : "Current Variance (s²₁)"}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={currentVar}
                    onChange={(e) => setCurrentVar(Number(e.target.value) || 0.1)}
                    className="vk-input"
                  />
                </div>
              </div>

              <div>
                <label className="vk-stat-label block mb-1">
                  {isFr ? "Événement télémétrique / Charge utile" : "Telemetry Event / Payload"}
                </label>
                <textarea
                  rows={2}
                  value={payload}
                  onChange={(e) => setPayload(e.target.value)}
                  className="vk-input"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void evaluateGate(false)}
                  disabled={running}
                  className="vk-btn vk-btn-primary"
                >
                  {isFr ? "Exécuter porte F-test (200)" : "Evaluate F-Test Gate (200)"}
                </button>
                <button
                  type="button"
                  onClick={() => void evaluateGate(true)}
                  disabled={running}
                  className="vk-btn vk-btn-danger"
                >
                  {isFr ? "Bloquer SSRF (423 · $0.00)" : "Block SSRF Attack (423 · $0.00)"}
                </button>
              </div>

              <div>
                <div className="vk-stat-label mb-1">
                  {isFr ? "Décision de la porte et reçu Edge" : "Gate Decision & Edge Receipt"}
                </div>
                <pre className="vk-console">{output}</pre>
              </div>
            </div>
          </div>
        </div>
      </section>

      <VeklomEcosystemSections
        activeProduct="runtime"
        productLabel="Agent Runtime"
        repo="veklom-agent-runtime"
        packageName="@veklom/agent-runtime"
        cliCommand="git clone https://github.com/veklom-dev/veklom-agent-runtime.git"
        quickstartCmd="npm install && npm run build"
      />
    </div>
  );
}
