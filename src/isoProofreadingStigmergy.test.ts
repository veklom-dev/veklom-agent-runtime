import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRuleRetirement, hopfieldProofread } from "./isoProofreadingStigmergy";

test("ISO-06 Hopfield and ISO-07 RetirementMonitor enforce orthogonal proofreading & auto-retirement", () => {
  assert.equal(hopfieldProofread({ stage1Passed: true, stage2Passed: true, orthogonal: true }).allowed, true);
  assert.equal(hopfieldProofread({ stage1Passed: true, stage2Passed: false, orthogonal: true }).allowed, false);
  assert.equal(hopfieldProofread({ stage1Passed: true, stage2Passed: true, orthogonal: false }).decision, "FALSIFIED_CORRELATED_STAGES");
  assert.equal(evaluateRuleRetirement({ ruleId: "a", falsePositives: 6, totalChecks: 100, reviewAgeDays: 2 }).retired, true);
  assert.equal(evaluateRuleRetirement({ ruleId: "b", falsePositives: 0, totalChecks: 100, reviewAgeDays: 32 }).retired, true);
  assert.equal(evaluateRuleRetirement({ ruleId: "c", falsePositives: 1, totalChecks: 100, reviewAgeDays: 10 }).retired, false);
});
