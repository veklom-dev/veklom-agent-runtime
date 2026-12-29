import test from "node:test";
import assert from "node:assert/strict";
import {
  ADVERSARIAL_BITS,
  BIT_E_STOP_HALTED,
  BIT_SCHEMA_INVALID,
  NATIVE_STATE_SCHEMA,
  NativeStateReceiptLedger,
  evaluateJobNativeStateAuthority,
} from "./nativeStateAuthorityGate";

function baseInput(overrides: Record<string, unknown> = {}) {
  const hash = "b".repeat(64);
  return {
    jobId: "job-101",
    workerId: "worker-alpha",
    expectedStateHash: hash,
    expectedTargetId: "queue-slot-1",
    expectedEpoch: 3,
    highwaterEpoch: 2,
    observed: {
      snapshotId: "snap-3",
      epoch: 3,
      stateHash: hash,
      targetId: "queue-slot-1",
      duplicateBidCount: 1,
      inShadow: false,
      overlayDetected: false,
      occluded: false,
    },
    ...overrides,
  };
}

test("nativeStateAuthorityGate allows valid state-bound job and verifies ledger", () => {
  const ledger = new NativeStateReceiptLedger();
  const res = evaluateJobNativeStateAuthority(baseInput(), ledger);
  assert.equal(res.schema, NATIVE_STATE_SCHEMA);
  assert.equal(res.allowed, true);
  assert.equal(res.httpStatus, 200);
  assert.equal(ledger.verify().valid, true);
});

test("nativeStateAuthorityGate blocks all 4 adversarial substitutions, stale hash, E-Stop, NaN, tamper", () => {
  for (const [bit, patch] of [
    [ADVERSARIAL_BITS.DOM_NODE_SPOOFING, { expectedTargetId: "evil" }],
    [ADVERSARIAL_BITS.BID_HIJACKING, { observed: { ...baseInput().observed, duplicateBidCount: 2 } }],
    [ADVERSARIAL_BITS.SHADOW_DOM_OCCLUSION, { observed: { ...baseInput().observed, inShadow: true } }],
    [ADVERSARIAL_BITS.TRANSPARENT_VISUAL_OVERLAY, { observed: { ...baseInput().observed, overlayDetected: true } }],
    [ADVERSARIAL_BITS.STALE_STATE_HASH, { expectedStateHash: "0".repeat(64) }],
  ] as const) {
    const r = evaluateJobNativeStateAuthority(baseInput(patch as any));
    assert.equal(r.allowed, false);
    assert.equal(r.httpStatus, 403);
    assert.ok((r.faultMask & bit) !== 0);
  }

  assert.equal(evaluateJobNativeStateAuthority(baseInput({ estopActive: true })).faultMask, BIT_E_STOP_HALTED);
  assert.equal(evaluateJobNativeStateAuthority(baseInput({ expectedEpoch: Number.NaN })).faultMask, BIT_SCHEMA_INVALID);

  const ledger = new NativeStateReceiptLedger();
  evaluateJobNativeStateAuthority(baseInput(), ledger);
  (ledger.getEntries() as any[])[0].jobId = "tampered";
  assert.equal(ledger.verify().valid, false);
});
