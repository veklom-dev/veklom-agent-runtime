import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { registerGovernanceRoutes } from "../server";
import { VEKLOM_CANONICAL_PAY_TO, X402FairUsageMeter } from "./x402FairUsage";

async function startEphemeralGovernanceServer(x402Meter: X402FairUsageMeter) {
  const app = express();
  app.use(express.json({ limit: "64kb" }));
  registerGovernanceRoutes(app, { x402Meter });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test("x402 & ISO live HTTP socket integration: pricing, free tier, Attack Immunity, 402, 409, rollback, 423, Auto-Cap, Hopfield", async () => {
  const meter = new X402FairUsageMeter({ clockMonth: () => "2026-12" });
  const srv = await startEphemeralGovernanceServer(meter);

  async function req(method: "GET" | "POST", route: string, body?: Record<string, unknown>) {
    const res = await fetch(`${srv.baseUrl}${route}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  try {
    // 1. GET /api/x402/pricing -> 200
    const pricing = await req("GET", "/api/x402/pricing");
    assert.equal(pricing.status, 200);
    assert.equal(pricing.json.ok, true);
    assert.equal(pricing.json.payTo, VEKLOM_CANONICAL_PAY_TO);
    assert.equal(pricing.json.monthlyAutoCapMicroUsdc, 49_000_000);
    assert.equal(pricing.json.networks.TESTNET.network, "eip155:84532");

    // 2. Free tier allowance -> 200 ($0.00)
    const free = await req("POST", "/api/x402/meter", { accountId: "http-free", decision: "ALLOW", tier: "deterministic" });
    assert.equal(free.status, 200);
    assert.equal(free.json.code, "FREE_TIER_ALLOWANCE");
    assert.equal(free.json.chargeMicroUsdc, 0);

    // 3. Attack Immunity (blocked/E-Stop) -> 200 ($0.00, zero spend increase)
    const immune = await req("POST", "/api/x402/meter", { accountId: "http-free", decision: "ESTOP_HALT", tier: "hybrid_roi" });
    assert.equal(immune.status, 200);
    assert.equal(immune.json.code, "ATTACK_IMMUNITY_FREE");
    assert.equal(immune.json.chargeMicroUsdc, 0);
    assert.equal(immune.json.account.spentMicroUsdc, 0);
    assert.equal(immune.json.account.immuneBlockedActions, 1);

    // 4. Past free tier without payment proof -> 402 + paymentRequirements
    meter.seedAccountForTest("http-paid", { totalActions: 10_000, spentMicroUsdc: 0 });
    const unpaid = await req("POST", "/api/x402/meter", { accountId: "http-paid", decision: "ALLOW", tier: "deterministic" });
    assert.equal(unpaid.status, 402);
    assert.equal(unpaid.json.code, "PAYMENT_REQUIRED");
    assert.equal(unpaid.json.paymentRequirements.payTo, VEKLOM_CANONICAL_PAY_TO);
    assert.equal(unpaid.json.paymentRequirements.maxAmountRequired, "100");
    assert.equal(unpaid.json.account.totalActions, 10_000);

    // 5. Past free tier with valid proof -> 200, exact micro-USDC debit
    const paid = await req("POST", "/api/x402/meter", {
      accountId: "http-paid",
      decision: "ALLOW",
      tier: "deterministic",
      paymentProof: "0xhttp_settled_proof_001",
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.json.code, "PAYMENT_VERIFIED");
    assert.equal(paid.json.chargeMicroUsdc, 100);
    assert.equal(paid.json.account.spentMicroUsdc, 100);
    assert.equal(paid.json.account.billedActions, 1);

    // 6. Replaying same paymentProof -> 409 PAYMENT_PROOF_REPLAY, zero double charge
    const replay = await req("POST", "/api/x402/meter", {
      accountId: "http-paid",
      decision: "ALLOW",
      tier: "deterministic",
      paymentProof: "0xhttp_settled_proof_001",
    });
    assert.equal(replay.status, 409);
    assert.equal(replay.json.code, "PAYMENT_PROOF_REPLAY");
    assert.equal(replay.json.account.spentMicroUsdc, 100);
    assert.equal(replay.json.account.billedActions, 1);

    // 7. Failed settlement -> 402 PAYMENT_FAILED, zero ledger mutation (rollback)
    const failed = await req("POST", "/api/x402/meter", {
      accountId: "http-paid",
      decision: "ALLOW",
      tier: "hybrid_roi",
      paymentStatus: "FAILED",
      paymentProof: "0xhttp_failed_proof_002",
    });
    assert.equal(failed.status, 402);
    assert.equal(failed.json.code, "PAYMENT_FAILED");
    assert.equal(failed.json.account.spentMicroUsdc, 100);
    assert.equal(failed.json.account.totalActions, 10_001);
    assert.equal(failed.json.account.failedPayments, 1);

    // 8. Per-agent spend ceiling exceeded -> 423 SPEND_CAP_EXCEEDED
    const agentCap = await req("POST", "/api/x402/meter", {
      accountId: "http-paid",
      decision: "ALLOW",
      tier: "hybrid_roi",
      agentSpendCapMicroUsdc: 200,
      paymentProof: "0xhttp_over_cap_003",
    });
    assert.equal(agentCap.status, 423);
    assert.equal(agentCap.json.code, "SPEND_CAP_EXCEEDED");
    assert.equal(agentCap.json.account.spentMicroUsdc, 100);

    // 9. LIVE_MAINNET without allowMainnet: true -> 423 MAINNET_LOCKED
    const locked = await req("POST", "/api/x402/meter", {
      accountId: "http-paid",
      decision: "ALLOW",
      networkMode: "LIVE_MAINNET",
    });
    assert.equal(locked.status, 423);
    assert.equal(locked.json.code, "MAINNET_LOCKED");

    // 10. Monthly $49 Auto-Cap reached -> 200 AUTO_CAP_REACHED_FREE ($0.00)
    meter.seedAccountForTest("http-cap", { totalActions: 500_000, spentMicroUsdc: 49_000_000 });
    const capped = await req("POST", "/api/x402/meter", { accountId: "http-cap", decision: "ALLOW", tier: "hybrid_roi" });
    assert.equal(capped.status, 200);
    assert.equal(capped.json.code, "AUTO_CAP_REACHED_FREE");
    assert.equal(capped.json.chargeMicroUsdc, 0);

    // 11. ISO-06 Hopfield two-stage proofreading over HTTP -> 200 valid / 403 correlated
    const hopOk = await req("POST", "/api/autonomy/iso/proofread", { stage1Passed: true, stage2Passed: true, orthogonal: true });
    assert.equal(hopOk.status, 200);
    assert.equal(hopOk.json.decision, "PROOFREAD_ALLOW");

    const hopBad = await req("POST", "/api/autonomy/iso/proofread", { stage1Passed: true, stage2Passed: true, orthogonal: false });
    assert.equal(hopBad.status, 403);
    assert.equal(hopBad.json.decision, "FALSIFIED_CORRELATED_STAGES");
  } finally {
    await srv.close();
  }
});
