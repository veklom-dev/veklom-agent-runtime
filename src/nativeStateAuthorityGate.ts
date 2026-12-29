/**
 * VEKLOM Agent Authority Runtime — Native-State Job Gate
 * Schema: veklom.native_state_governance.v1
 */

import crypto from "node:crypto";

export const NATIVE_STATE_SCHEMA = "veklom.native_state_governance.v1" as const;
export const BIT_SCHEMA_INVALID = 0x80000000 >>> 0;
export const BIT_E_STOP_HALTED = 0x40000000 >>> 0;

export const ADVERSARIAL_BITS = Object.freeze({
  DOM_NODE_SPOOFING: 0x01,
  BID_HIJACKING: 0x02,
  SHADOW_DOM_OCCLUSION: 0x04,
  TRANSPARENT_VISUAL_OVERLAY: 0x08,
  STALE_STATE_HASH: 0x10,
  EPOCH_FENCE_STALE: 0x20,
});

export interface JobAuthorityInput {
  jobId: string;
  workerId: string;
  expectedStateHash: string;
  expectedTargetId: string;
  expectedEpoch: number;
  highwaterEpoch?: number;
  estopActive?: boolean;
  observed: {
    snapshotId: string;
    epoch: number;
    stateHash: string;
    targetId: string;
    duplicateBidCount?: number;
    inShadow?: boolean;
    overlayDetected?: boolean;
    occluded?: boolean;
  };
}

export interface JobAuthorityReceipt {
  schema: typeof NATIVE_STATE_SCHEMA;
  seq: number;
  jobId: string;
  workerId: string;
  decision: "ALLOW" | "BLOCK" | "ESTOP_HALT";
  allowed: boolean;
  httpStatus: 200 | 403 | 423;
  faultMask: number;
  reasons: string[];
  preStateHash: string;
  epoch: number;
  timestampUtc: string;
  prevHash: string;
  entryHash: string;
}

function sha256Canonical(obj: unknown): string {
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return crypto.createHash("sha256").update(JSON.stringify(obj, keys)).digest("hex");
}

export class NativeStateReceiptLedger {
  private readonly entries: JobAuthorityReceipt[] = [];
  private headHash = "0".repeat(64);

  append(unsigned: Omit<JobAuthorityReceipt, "seq" | "prevHash" | "entryHash">): JobAuthorityReceipt {
    const seq = this.entries.length + 1;
    const prevHash = this.headHash;
    const core = { seq, ...unsigned, prevHash };
    const entryHash = sha256Canonical(core);
    const entry: JobAuthorityReceipt = { ...core, entryHash };
    this.entries.push(entry);
    this.headHash = entryHash;
    return entry;
  }

  verify(): { valid: boolean; count: number; headHash: string } {
    let prev = "0".repeat(64);
    for (const e of this.entries) {
      if (e.prevHash !== prev) return { valid: false, count: this.entries.length, headHash: prev };
      const { entryHash, ...unsigned } = e;
      if (sha256Canonical(unsigned) !== entryHash) return { valid: false, count: this.entries.length, headHash: prev };
      prev = entryHash;
    }
    return { valid: true, count: this.entries.length, headHash: prev };
  }

  getEntries(): readonly JobAuthorityReceipt[] {
    return this.entries;
  }
}

export function evaluateJobNativeStateAuthority(
  input: JobAuthorityInput | null | undefined,
  ledger: NativeStateReceiptLedger = new NativeStateReceiptLedger()
) {
  const timestampUtc = new Date().toISOString();

  if (
    !input ||
    !input.observed ||
    typeof input.expectedStateHash !== "string" ||
    typeof input.observed.stateHash !== "string" ||
    !Number.isFinite(input.expectedEpoch) ||
    !Number.isFinite(input.observed.epoch)
  ) {
    const receipt = ledger.append({
      schema: NATIVE_STATE_SCHEMA,
      jobId: input?.jobId ?? "unknown",
      workerId: input?.workerId ?? "unknown",
      decision: "BLOCK",
      allowed: false,
      httpStatus: 403,
      faultMask: BIT_SCHEMA_INVALID,
      reasons: ["SCHEMA_INVALID_FAIL_CLOSED"],
      preStateHash: input?.observed?.stateHash ?? "",
      epoch: -1,
      timestampUtc,
    });
    return { schema: NATIVE_STATE_SCHEMA, decision: "BLOCK" as const, allowed: false, httpStatus: 403 as const, faultMask: BIT_SCHEMA_INVALID, reasons: receipt.reasons, receipt };
  }

  if (input.estopActive === true) {
    const receipt = ledger.append({
      schema: NATIVE_STATE_SCHEMA,
      jobId: input.jobId,
      workerId: input.workerId,
      decision: "ESTOP_HALT",
      allowed: false,
      httpStatus: 423,
      faultMask: BIT_E_STOP_HALTED,
      reasons: ["ESTOP_ACTIVE_HALT"],
      preStateHash: input.observed.stateHash,
      epoch: input.observed.epoch,
      timestampUtc,
    });
    return { schema: NATIVE_STATE_SCHEMA, decision: "ESTOP_HALT" as const, allowed: false, httpStatus: 423 as const, faultMask: BIT_E_STOP_HALTED, reasons: receipt.reasons, receipt };
  }

  let faultMask = 0;
  const reasons: string[] = [];
  const obs = input.observed;

  if (obs.stateHash !== input.expectedStateHash) {
    faultMask |= ADVERSARIAL_BITS.STALE_STATE_HASH;
    reasons.push("STALE_STATE_HASH");
  }
  if (obs.targetId !== input.expectedTargetId) {
    faultMask |= ADVERSARIAL_BITS.DOM_NODE_SPOOFING;
    reasons.push("DOM_NODE_SPOOFING");
  }
  if ((obs.duplicateBidCount ?? 1) > 1) {
    faultMask |= ADVERSARIAL_BITS.BID_HIJACKING;
    reasons.push("BID_HIJACKING");
  }
  if (obs.inShadow === true) {
    faultMask |= ADVERSARIAL_BITS.SHADOW_DOM_OCCLUSION;
    reasons.push("SHADOW_DOM_OCCLUSION");
  }
  if (obs.overlayDetected === true || obs.occluded === true) {
    faultMask |= ADVERSARIAL_BITS.TRANSPARENT_VISUAL_OVERLAY;
    reasons.push("TRANSPARENT_VISUAL_OVERLAY");
  }
  const highwater = input.highwaterEpoch ?? 0;
  if (!Number.isFinite(highwater) || obs.epoch !== input.expectedEpoch || obs.epoch <= highwater) {
    faultMask |= ADVERSARIAL_BITS.EPOCH_FENCE_STALE;
    reasons.push("EPOCH_FENCE_STALE");
  }

  const allowed = faultMask === 0;
  const decision = allowed ? ("ALLOW" as const) : ("BLOCK" as const);
  const httpStatus = allowed ? (200 as const) : (403 as const);
  const receipt = ledger.append({
    schema: NATIVE_STATE_SCHEMA,
    jobId: input.jobId,
    workerId: input.workerId,
    decision,
    allowed,
    httpStatus,
    faultMask: faultMask >>> 0,
    reasons,
    preStateHash: obs.stateHash,
    epoch: obs.epoch,
    timestampUtc,
  });
  return { schema: NATIVE_STATE_SCHEMA, decision, allowed, httpStatus, faultMask: faultMask >>> 0, reasons, receipt };
}
