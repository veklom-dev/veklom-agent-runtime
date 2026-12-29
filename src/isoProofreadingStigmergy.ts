/**
 * ISO-06 (Hopfield Two-Stage Proofreading) & ISO-07 (RetirementMonitor >5% FP / >30d)
 * for VEKLOM Agent Authority Runtime.
 */

export function hopfieldProofread(input: { stage1Passed?: boolean; stage2Passed?: boolean; orthogonal?: boolean }) {
  if (input.orthogonal === false) {
    return { allowed: false, httpStatus: 403 as const, decision: "FALSIFIED_CORRELATED_STAGES" as const, reason: "Stage 2 must be orthogonal to Stage 1." };
  }
  if (input.stage1Passed === true && input.stage2Passed === true) {
    return { allowed: true, httpStatus: 200 as const, decision: "PROOFREAD_ALLOW" as const, reason: "Independent two-stage Hopfield verification passed." };
  }
  return { allowed: false, httpStatus: 403 as const, decision: "PROOFREAD_REJECT" as const, reason: "Rejected by Hopfield proofreading gate." };
}

export function evaluateRuleRetirement(input: { ruleId: string; falsePositives: number; totalChecks: number; reviewAgeDays: number; maxFpRate?: number; maxAgeDays?: number }) {
  const maxFp = input.maxFpRate ?? 0.05;
  const maxAge = input.maxAgeDays ?? 30;
  const fpRate = input.totalChecks > 0 ? input.falsePositives / input.totalChecks : 0;
  const reasons: string[] = [];
  if (fpRate > maxFp) reasons.push(`FP_RATE_EXCEEDED:${(fpRate * 100).toFixed(2)}%`);
  if (input.reviewAgeDays > maxAge) reasons.push(`REVIEW_EXPIRED:${input.reviewAgeDays}d`);
  return { ruleId: input.ruleId, retired: reasons.length > 0, status: reasons.length > 0 ? "AUTO_RETIRED" : "ACTIVE", fpRate: Number(fpRate.toFixed(4)), reviewAgeDays: input.reviewAgeDays, reasons };
}
