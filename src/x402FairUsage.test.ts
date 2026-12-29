import test from "node:test";
import assert from "node:assert/strict";
import { BASE_MAINNET_USDC, VEKLOM_CANONICAL_PAY_TO, quoteX402FairUsage } from "./x402FairUsage";

test("x402FairUsage enforces free tier, Attack Immunity, Auto-Cap, spend cap, and mainnet guard", () => {
  assert.equal(quoteX402FairUsage({ decision: "BLOCK", usedMonthlyActions: 99_999 }).code, "ATTACK_IMMUNITY_FREE");
  assert.equal(quoteX402FairUsage({ decision: "ALLOW", usedMonthlyActions: 0 }).code, "FREE_TIER_ALLOWANCE");
  assert.equal(quoteX402FairUsage({ decision: "ALLOW", usedMonthlyActions: 20_000, spentMonthlyMicroUsdc: 49_000_000 }).code, "AUTO_CAP_REACHED_FREE");
  assert.equal(quoteX402FairUsage({ decision: "ALLOW", usedMonthlyActions: 20_000, spentMonthlyMicroUsdc: 1000, agentSpendCapMicroUsdc: 1050 }).httpStatus, 423);
  assert.equal(quoteX402FairUsage({ decision: "ALLOW", networkMode: "LIVE_MAINNET" }).httpStatus, 423);

  const req = quoteX402FairUsage({ decision: "ALLOW", tier: "hybrid_roi", usedMonthlyActions: 12_000, networkMode: "LIVE_MAINNET", allowMainnet: true });
  assert.equal(req.httpStatus, 402);
  assert.equal(req.paymentRequirements?.payTo, VEKLOM_CANONICAL_PAY_TO);
  assert.equal(req.paymentRequirements?.asset, BASE_MAINNET_USDC);
  assert.equal(req.paymentRequirements?.maxAmountRequired, "500");
});
