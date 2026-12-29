import crypto from 'crypto';

export interface ChainedLedgerRecord {
  id: string;
  sequence: number;
  timestamp: string;
  eventType: 'IDENTITY' | 'AUTHORITY' | 'EXECUTION' | 'PROOF' | 'AUTONOMY';
  agentId: string;
  action: string;
  memo: string;
  prevHash: string;
  entryHash: string;
  verified: boolean;
}

export function computeLedgerEntryHash(record: {
  sequence: number;
  timestamp: string;
  eventType: string;
  agentId: string;
  action: string;
  memo: string;
  prevHash: string;
}): string {
  const canonicalPayload = JSON.stringify({
    s: record.sequence,
    t: record.timestamp,
    e: record.eventType,
    a: record.agentId,
    x: record.action,
    m: record.memo,
    p: record.prevHash,
  });
  return crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
}

export interface ChainVerificationReport {
  valid: boolean;
  checkedCount: number;
  brokenSequence: number | null;
  reason: string;
  headHash: string;
  verifiedAt: string;
}

/**
 * Verifies cryptographic continuity and SHA-256 integrity across the full
 * ordered ledger chain (oldest sequence first).
 */
export function verifyLedgerChain(entriesNewestFirst: ChainedLedgerRecord[]): ChainVerificationReport {
  const verifiedAt = new Date().toISOString();
  if (entriesNewestFirst.length === 0) {
    return {
      valid: true,
      checkedCount: 0,
      brokenSequence: null,
      reason: 'Ledger is empty.',
      headHash: 'GENESIS',
      verifiedAt,
    };
  }

  const ordered = [...entriesNewestFirst].sort((a, b) => a.sequence - b.sequence);
  let expectedPrev = ordered[0].sequence === 1 ? 'GENESIS' : ordered[0].prevHash;

  for (const entry of ordered) {
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: ordered.length,
        brokenSequence: entry.sequence,
        reason: `Broken prevHash linkage at sequence #${entry.sequence}.`,
        headHash: entriesNewestFirst[0].entryHash,
        verifiedAt,
      };
    }
    const recomputed = computeLedgerEntryHash(entry);
    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        checkedCount: ordered.length,
        brokenSequence: entry.sequence,
        reason: `SHA-256 digest mismatch at sequence #${entry.sequence} (possible payload tampering).`,
        headHash: entriesNewestFirst[0].entryHash,
        verifiedAt,
      };
    }
    expectedPrev = entry.entryHash;
  }

  return {
    valid: true,
    checkedCount: ordered.length,
    brokenSequence: null,
    reason: `All ${ordered.length} chained SHA-256 entries verified intact.`,
    headHash: ordered[ordered.length - 1].entryHash,
    verifiedAt,
  };
}
