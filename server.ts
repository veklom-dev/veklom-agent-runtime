import express from "express";
import path from "path";
import dns from "dns";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { AutonomyEngine } from "./server/autonomyEngine";
import { clampString, safeEqual, sanitizeId } from "./server/security";
import { NativeStateReceiptLedger, evaluateJobNativeStateAuthority } from "./src/nativeStateAuthorityGate";
import { X402FairUsageMeter, X402_PRICING_SCHEDULE, quoteX402FairUsage } from "./src/x402FairUsage";
import { hopfieldProofread } from "./src/isoProofreadingStigmergy";

dotenv.config();
dns.setDefaultResultOrder("ipv4first");

const engine = new AutonomyEngine();
const nativeStateLedger = new NativeStateReceiptLedger();
const defaultX402Meter = new X402FairUsageMeter();

export function registerGovernanceRoutes(
  app: express.Express,
  deps?: { x402Meter?: X402FairUsageMeter; nativeStateLedger?: NativeStateReceiptLedger },
) {
  const ledger = deps?.nativeStateLedger ?? nativeStateLedger;
  const x402Meter = deps?.x402Meter ?? defaultX402Meter;

  // VEKLOM North-Star 6-Stage Native-State Governance verification (RCPT-1425..1428)
  app.post("/api/autonomy/native-state/verify", (req, res) => {
    const verdict = evaluateJobNativeStateAuthority(req.body, ledger);
    res.status(verdict.httpStatus).json(verdict);
  });

  // VEKLOM x402 Fair-Usage Pricing, Quote & Live Metering endpoints
  app.get("/api/x402/pricing", (_req, res) => {
    res.json({ ok: true, ...X402_PRICING_SCHEDULE });
  });

  app.post("/api/x402/quote", (req, res) => {
    const quote = quoteX402FairUsage(req.body || {});
    res.status(quote.httpStatus).json(quote);
  });

  app.post("/api/x402/meter", (req, res) => {
    const out = x402Meter.meter(req.body || {});
    res.status(out.httpStatus).json(out);
  });

  app.post("/api/autonomy/iso/proofread", (req, res) => {
    const out = hopfieldProofread(req.body || {});
    res.status(out.httpStatus).json(out);
  });
}

/**
 * Verifies external ingestion requests against FACTORY_API_KEY when set.
 * Uses constant-time comparison to avoid timing side channels.
 */
function requireFactoryKey(req: express.Request, res: express.Response, next: express.NextFunction) {
  const configuredKey = process.env.FACTORY_API_KEY?.trim();
  if (!configuredKey) {
    // Allow local/preview ingestion before secret is configured, while surfacing status in UI
    return next();
  }

  const headerKey = typeof req.headers["x-factory-key"] === "string" ? req.headers["x-factory-key"].trim() : "";
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const provided = headerKey || bearerKey;

  if (!provided || !safeEqual(provided, configuredKey)) {
    return res.status(401).json({
      status: "error",
      error: "Unauthorized. Provide a valid x-factory-key or Bearer FACTORY_API_KEY header.",
    });
  }
  return next();
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 4730);

  app.set("trust proxy", 1);
  app.use(express.json({ limit: "512kb" }));

  // Start the continuous autonomous watchdog runtime on boot
  engine.start();

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    const snap = engine.getSnapshot();
    res.json({
      status: "ok",
      autonomyRunning: snap.running,
      cycleCount: snap.cycleCount,
      ledgerValid: snap.stats.ledgerValid,
    });
  });

  // Full live state snapshot for the control plane dashboard
  app.get("/api/autonomy/state", (_req, res) => {
    res.json(engine.getSnapshot());
  });

  // Trigger an immediate autonomous evaluation cycle
  app.post("/api/autonomy/tick", async (_req, res) => {
    const snapshot = await engine.runCycle();
    res.json(snapshot);
  });

  registerGovernanceRoutes(app);

  // Update autonomous runtime settings (mode, interval, webhook URL, CALB toggles)
  app.post("/api/autonomy/config", (req, res) => {
    const updated = engine.updateConfig(req.body || {});
    res.json({ status: "ok", config: updated, snapshot: engine.getSnapshot() });
  });

  // Metric alpha sensitivity control
  app.post("/api/autonomy/metrics/:metricId/alpha", (req, res) => {
    const metricId = sanitizeId(req.params.metricId, "MET");
    const alpha = Number(req.body?.alpha);
    const updated = engine.setMetricAlpha(metricId, alpha);
    if (!updated) {
      return res.status(404).json({ status: "error", error: "Metric not found" });
    }
    return res.json({ status: "ok", metric: updated, snapshot: engine.getSnapshot() });
  });

  // Autonomous policy management
  app.post("/api/autonomy/policies", (req, res) => {
    const body = req.body || {};
    const name = clampString(body.name, 100);
    const metricName = clampString(body.metricName, 100, "*");
    const triggerState = body.triggerState;
    const actionType = body.actionType;

    if (!name || !["warning", "anomaly", "offline"].includes(triggerState) || !["webhook", "pause_worker", "ai_triage", "log_only"].includes(actionType)) {
      return res.status(400).json({ status: "error", error: "Invalid policy fields" });
    }

    const policy = engine.upsertPolicy({
      policyId: body.policyId,
      name,
      metricName,
      triggerState,
      actionType,
      targetWorkerId: body.targetWorkerId,
      cooldownSeconds: Number(body.cooldownSeconds ?? 30),
      enabled: typeof body.enabled === "boolean" ? body.enabled : true,
    });
    return res.json({ status: "ok", policy, snapshot: engine.getSnapshot() });
  });

  app.post("/api/autonomy/policies/:policyId/toggle", (req, res) => {
    const toggled = engine.togglePolicy(req.params.policyId);
    if (!toggled) return res.status(404).json({ status: "error", error: "Policy not found" });
    return res.json({ status: "ok", policy: toggled, snapshot: engine.getSnapshot() });
  });

  app.delete("/api/autonomy/policies/:policyId", (req, res) => {
    const removed = engine.deletePolicy(req.params.policyId);
    if (!removed) return res.status(404).json({ status: "error", error: "Policy not found" });
    return res.json({ status: "ok", snapshot: engine.getSnapshot() });
  });

  // Worker management & pause/resume
  app.post("/api/autonomy/workers", (req, res) => {
    const body = req.body || {};
    const workerId = sanitizeId(body.workerId || body.name, "AGT");
    const worker = engine.ingestHeartbeat({
      workerId,
      name: clampString(body.name, 100, workerId),
      role: body.role,
      status: body.status || "idle",
      currentTask: clampString(body.currentTask, 240, "Registered via control plane"),
      progress: Number(body.progress ?? 0),
      energyUsedMj: Number(body.energyUsedMj ?? 0),
      costUsd: Number(body.costUsd ?? 0),
    });
    return res.json({ status: "ok", worker, snapshot: engine.getSnapshot() });
  });

  app.post("/api/autonomy/workers/:workerId/status", (req, res) => {
    const status = req.body?.status;
    if (!["idle", "active", "paused", "warning", "offline"].includes(status)) {
      return res.status(400).json({ status: "error", error: "Invalid worker status" });
    }
    const clearAutoPause = Boolean(req.body?.clearAutoPause ?? status === "active");
    const worker = engine.setWorkerStatus(req.params.workerId, status, clearAutoPause);
    if (!worker) return res.status(404).json({ status: "error", error: "Worker not found" });
    return res.json({ status: "ok", worker, snapshot: engine.getSnapshot() });
  });

  app.delete("/api/autonomy/workers/:workerId", (req, res) => {
    const removed = engine.deleteWorker(req.params.workerId);
    if (!removed) return res.status(404).json({ status: "error", error: "Worker not found" });
    return res.json({ status: "ok", snapshot: engine.getSnapshot() });
  });

  // Incident resolution
  app.post("/api/autonomy/incidents/:incidentId/resolve", (req, res) => {
    const inc = engine.resolveIncident(req.params.incidentId);
    if (!inc) return res.status(404).json({ status: "error", error: "Incident not found or already resolved" });
    return res.json({ status: "ok", incident: inc, snapshot: engine.getSnapshot() });
  });

  // Built-in end-to-end self-test trigger (routes a real spike through F-test + ledger + policy + webhook + Gemini)
  app.post("/api/autonomy/self-test", async (req, res) => {
    const metricName = clampString(req.body?.metricName, 100, "Token Cost per Output");
    const value = Number(req.body?.value ?? 14.5);
    const workerId = req.body?.workerId ? sanitizeId(req.body.workerId, "AGT") : "AGT-SCRIPT-01";
    const result = await engine.ingestTelemetry({
      metricName,
      value,
      workerId,
      source: "self_test",
    });
    res.json({ status: "ok", ...result, snapshot: engine.getSnapshot() });
  });

  // Restore saved cloud settings, policies, and workers into the running engine on sign-in
  app.post("/api/autonomy/hydrate", (req, res) => {
    const body = req.body || {};
    engine.hydrateState({
      config: body.config,
      policies: body.policies,
      workers: body.workers,
    });
    res.json({ status: "ok", snapshot: engine.getSnapshot() });
  });

  // ---- Autonomous Job Queue (enqueue, claim, complete, fail/retry, requeue) ----

  app.get("/api/jobs", (_req, res) => {
    res.json(engine.getSnapshot().jobs);
  });

  app.post("/api/jobs", (req, res) => {
    const body = req.body || {};
    if (!body.title) {
      return res.status(400).json({ status: "error", error: "Missing required field: title" });
    }
    const job = engine.enqueueJob({
      title: body.title,
      taskType: body.taskType,
      priority: body.priority,
      deferrable: Boolean(body.deferrable),
      maxAttempts: body.maxAttempts,
      payload: body.payload,
    });
    return res.json({ status: "ok", job, snapshot: engine.getSnapshot() });
  });

  app.post("/api/ingest/job", requireFactoryKey, (req, res) => {
    const body = req.body || {};
    if (!body.title) {
      return res.status(400).json({ status: "error", error: "Missing required field: title" });
    }
    const job = engine.enqueueJob({
      title: body.title,
      taskType: body.taskType,
      priority: body.priority,
      deferrable: Boolean(body.deferrable),
      maxAttempts: body.maxAttempts,
      payload: body.payload,
    });
    return res.json({ status: "ok", job });
  });

  app.post("/api/jobs/claim", requireFactoryKey, (req, res) => {
    const workerId = clampString(req.body?.workerId, 64, "AGT-SCRIPT-01");
    const leaseSeconds = Number(req.body?.leaseSeconds ?? 90);
    const job = engine.claimNextJob(workerId, leaseSeconds);
    return res.json({ status: "ok", job, snapshot: engine.getSnapshot() });
  });

  app.post("/api/jobs/:jobId/complete", requireFactoryKey, async (req, res) => {
    const job = await engine.completeJob(req.params.jobId, {
      latencyMs: req.body?.latencyMs !== undefined ? Number(req.body.latencyMs) : undefined,
      costUsd: req.body?.costUsd !== undefined ? Number(req.body.costUsd) : undefined,
      resultSummary: req.body?.resultSummary,
    });
    if (!job) return res.status(404).json({ status: "error", error: "Job not found or already finalized" });
    return res.json({ status: "ok", job, snapshot: engine.getSnapshot() });
  });

  app.post("/api/jobs/:jobId/fail", requireFactoryKey, async (req, res) => {
    const job = await engine.failJob(req.params.jobId, req.body?.error);
    if (!job) return res.status(404).json({ status: "error", error: "Job not found or already finalized" });
    return res.json({ status: "ok", job, snapshot: engine.getSnapshot() });
  });

  app.post("/api/jobs/:jobId/requeue", (req, res) => {
    const job = engine.requeueJob(req.params.jobId);
    if (!job) return res.status(404).json({ status: "error", error: "Job not found or already completed" });
    return res.json({ status: "ok", job, snapshot: engine.getSnapshot() });
  });

  // ---- External AI Factory Ingestion API (auth-protected via FACTORY_API_KEY) ----

  app.post("/api/ingest/telemetry", requireFactoryKey, async (req, res) => {
    try {
      const body = req.body || {};
      const result = await engine.ingestTelemetry({
        metricId: body.metricId,
        metricName: body.metricName,
        value: Number(body.value),
        unit: body.unit,
        category: body.category,
        workerId: body.workerId,
        source: "ingested",
      });
      return res.json({ status: "ok", ...result });
    } catch (err: any) {
      return res.status(400).json({ status: "error", error: err?.message || "Invalid telemetry payload" });
    }
  });

  app.post("/api/ingest/heartbeat", requireFactoryKey, (req, res) => {
    const body = req.body || {};
    if (!body.workerId) {
      return res.status(400).json({ status: "error", error: "Missing required field: workerId" });
    }
    const worker = engine.ingestHeartbeat({
      workerId: body.workerId,
      name: body.name,
      role: body.role,
      status: body.status,
      currentTask: body.currentTask,
      progress: body.progress,
      energyUsedMj: body.energyUsedMj,
      costUsd: body.costUsd,
    });
    return res.json({ status: "ok", worker });
  });

  app.post("/api/ingest/event", requireFactoryKey, (req, res) => {
    const body = req.body || {};
    const allowedTypes = ["IDENTITY", "AUTHORITY", "EXECUTION", "PROOF", "AUTONOMY"] as const;
    const eventType = allowedTypes.includes(body.eventType) ? body.eventType : "EXECUTION";
    const entry = engine.appendLedger(
      eventType,
      clampString(body.agentId, 64, "EXT-AGENT"),
      clampString(body.action, 200, "External event"),
      clampString(body.memo, 1000, "")
    );
    return res.json({ status: "ok", entry });
  });

  // ---- Cryptographic SHA-256 Chain Verification ----

  app.post("/api/ledger/verify", (_req, res) => {
    const report = engine.verifyLedger();
    res.json(report);
  });

  app.post("/api/ledger/append", (req, res) => {
    const body = req.body || {};
    const allowedTypes = ["IDENTITY", "AUTHORITY", "EXECUTION", "PROOF", "AUTONOMY"] as const;
    const eventType = allowedTypes.includes(body.eventType) ? body.eventType : "EXECUTION";
    const entry = engine.appendLedger(
      eventType,
      clampString(body.agentId, 64, "SYS-UI"),
      clampString(body.action, 200, "Operator event"),
      clampString(body.memo, 1000, "")
    );
    res.json({ status: "ok", entry, snapshot: engine.getSnapshot() });
  });

  // ---- SSRF-Safe Outbound Webhook Dispatcher ----

  app.get("/api/webhook-logs", (_req, res) => {
    res.json(engine.getSnapshot().webhookLogs);
  });

  app.post("/api/trigger-alert", async (req, res) => {
    const { url, payload } = req.body || {};
    const result = await engine.dispatchWebhook(String(url || ""), payload && typeof payload === "object" ? payload : {});
    return res.json({
      status: result.status === "delivered" ? "success" : "failed",
      statusCode: result.statusCode,
      error: result.error,
      log: result,
      snapshot: engine.getSnapshot(),
    });
  });

  // ---- AI Audit Powered by Gemini Interactions API ----

  app.post("/api/analyze-ledger", async (req, res) => {
    const { prompt } = req.body || {};
    const result = await engine.analyzeLedgerWithGemini(String(prompt || "Summarize operational health."));
    if (result.status !== 200) {
      return res.status(result.status).json({ status: "error", error: result.error });
    }
    return res.json({ status: "success", text: result.text, snapshot: engine.getSnapshot() });
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Veklom Autonomous Server running on http://localhost:${PORT}`);
  });
}

const isMainEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  startServer();
}
