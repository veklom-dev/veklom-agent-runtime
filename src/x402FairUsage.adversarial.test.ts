import test from "node:test";
import assert from "node:assert/strict";
import { X402FairUsageMeter, X402_PRICING_SCHEDULE, quoteX402FairUsage } from "./x402FairUsage";

test("x402 adversarial: 1,000-call concurrent burst honors free tier, Auto-Cap & Attack Immunity", async () => {
  const meter = new X402FairUsageMeter({ clockMonth: () => "2026-12" });
  meter.seedAccountForTest("burst-acct", { totalActions: 9_990, spentMicroUsdc: 48_995_000 });

  let allowedPaid = 0;
  let autoCapFree = 0;
  let immuneBlocked = 0;
  let unpaid402 = 0;

  const jobs = Array.from({ length: 1_000 }, (_, i) =>
    Promise.resolve().then(() => {
      if (i % 5 === 0) {
        return meter.meter({ accountId: "burst-acct", decision: "BLOCK", tier: "hybrid_roi" });
      }
      if (i % 17 === 0) {
        return meter.meter({ accountId: "burst-acct", decision: "ALLOW", tier: "deterministic" });
      }
      return meter.meter({
        accountId: "burst-acct",
        decision: "ALLOW",
        tier: i % 2 === 0 ? "hybrid_roi" : "deterministic",
        paymentProof: `0xburst_${i.toString().padStart(6, "0")}`,
      });
    })
  );

  const results = await Promise.all(jobs);
  for (const r of results) {
    if (r.code === "ATTACK_IMMUNITY_FREE") {
      immuneBlocked += 1;
      assert.equal(r.chargeMicroUsdc, 0);
    } else if (r.code === "AUTO_CAP_REACHED_FREE") {
      autoCapFree += 1;
      assert.equal(r.chargeMicroUsdc, 0);
    } else if (r.code === "PAYMENT_VERIFIED") {
      allowedPaid += 1;
    } else if (r.httpStatus === 402) {
      unpaid402 += 1;
    }
  }

  const acct = meter.getAccount("burst-acct");
  assert.ok(acct.spentMicroUsdc <= X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc, "spent must NEVER exceed $49 Auto-Cap");
  assert.equal(acct.spentMicroUsdc, X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc);
  assert.equal(immuneBlocked, 200);
  assert.ok(allowedPaid > 0 && autoCapFree > 0 && unpaid402 > 0);
});

test("x402 adversarial: replay protection (409), failed-payment rollback (402), negative/NaN (400)", () => {
  const meter = new X402FairUsageMeter({ clockMonth: () => "2026-12" });
  meter.seedAccountForTest("replay-acct", { totalActions: 10_000, spentMicroUsdc: 0 });

  const first = meter.meter({ accountId: "replay-acct", decision: "ALLOW", tier: "deterministic", paymentProof: "0xonce_only_1234" });
  assert.equal(first.httpStatus, 200);
  assert.equal(first.chargeMicroUsdc, 100);

  const replay = meter.meter({ accountId: "replay-acct", decision: "ALLOW", tier: "deterministic", paymentProof: "0xonce_only_1234" });
  assert.equal(replay.httpStatus, 409);
  assert.equal(replay.code, "PAYMENT_PROOF_REPLAY");
  assert.equal(meter.getAccount("replay-acct").spentMicroUsdc, 100);
  assert.equal(meter.getAccount("replay-acct").totalActions, 10_001);

  const failed = meter.meter({ accountId: "replay-acct", decision: "ALLOW", tier: "hybrid_roi", paymentStatus: "FAILED", paymentProof: "0xbad_pay_1234" });
  assert.equal(failed.httpStatus, 402);
  assert.equal(failed.code, "PAYMENT_FAILED");
  assert.equal(meter.getAccount("replay-acct").failedPayments, 1);
  assert.equal(meter.getAccount("replay-acct").totalActions, 10_001);
  assert.equal(meter.getAccount("replay-acct").spentMicroUsdc, 100);

  assert.equal(quoteX402FairUsage({ usedMonthlyActions: -1 }).httpStatus, 400);
  assert.equal(quoteX402FairUsage({ spentMonthlyMicroUsdc: Number.NaN }).httpStatus, 400);
  assert.equal(quoteX402FairUsage({ agentSpendCapMicroUsdc: Number.POSITIVE_INFINITY }).httpStatus, 400);
});

test("x402 adversarial: deterministic monthly rollover resets free tier & Auto-Cap cleanly", () => {
  let activeMonth = "2026-12";
  const meter = new X402FairUsageMeter({ clockMonth: () => activeMonth });
  meter.seedAccountForTest("roll-acct", { totalActions: 500_000, spentMicroUsdc: 49_000_000 });
  assert.equal(meter.meter({ accountId: "roll-acct", decision: "ALLOW" }).code, "AUTO_CAP_REACHED_FREE");

  activeMonth = "2027-01";
  const jan = meter.meter({ accountId: "roll-acct", decision: "ALLOW" });
  assert.equal(jan.code, "FREE_TIER_ALLOWANCE");
  assert.equal(jan.account.month, "2027-01");
  assert.equal(jan.account.spentMicroUsdc, 0);
  assert.equal(jan.account.totalActions, 1);

  const badClock = new X402FairUsageMeter({ clockMonth: () => "2027-99" });
  assert.throws(() => badClock.getAccount("roll-acct"), /Invalid server month key/);
});
