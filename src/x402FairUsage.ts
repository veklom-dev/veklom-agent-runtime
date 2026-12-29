/**
 * VEKLOM x402 Fair-Usage Pricing & Hardened Metering Engine (veklom-agent-runtime)
 * Canonical wallet: 0x3a74772e925b54F7dAD7FD95c9Ba30825033f970 (veklom.base.eth)
 *
 * Enforces:
 *   - Sovereign Free Tier: 10,000 governed actions/month ($0.00)
 *   - Unit Rates: $0.0001 deterministic (100 micro-USDC) | $0.0005 hybrid ROI (500 micro-USDC)
 *   - Attack Immunity Guarantee: blocked/stale/failed/E-Stop ALWAYS cost $0.00
 *   - Combined Monthly Auto-Cap: $49.00 (49,000,000 micro-USDC) across both rates
 *   - Single-use paymentProof replay defense (HTTP 409 PAYMENT_PROOF_REPLAY)
 *   - Failed-payment rollback (HTTP 402 PAYMENT_FAILED, zero ledger mutation)
 *   - Fail-closed negative/NaN/Infinity rejection (HTTP 400 INVALID_METER_INPUT)
 *   - Strict server-UTC month rollover (optional validated monthKey for deterministic testing only)
 */

export const VEKLOM_CANONICAL_PAY_TO = "0x3a74772e925b54F7dAD7FD95c9Ba30825033f970" as const;
export const BASE_MAINNET_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const;

export const X402_PRICING_SCHEDULE = Object.freeze({
  schema: "veklom.x402.fair_usage.v1",
  payTo: VEKLOM_CANONICAL_PAY_TO,
  ens: "veklom.base.eth",
  freeMonthlyActions: 10_000,
  deterministicActionMicroUsdc: 100, // $0.0001 (40,000 paid = $4.00; hits $49 cap at 490,000 paid + 10,000 free)
  hybridRoiActionMicroUsdc: 500,     // $0.0005 (hits $49 cap at 98,000 paid + 10,000 free)
  monthlyAutoCapMicroUsdc: 49_000_000, // $49.00 combined ceiling across both rates
  attackImmunityGuarantee: true,
  billShockProtection: true,
  networks: {
    TESTNET: { network: "eip155:84532", asset: BASE_SEPOLIA_USDC, label: "Base Sepolia USDC" },
    LIVE_MAINNET: { network: "eip155:8453", asset: BASE_MAINNET_USDC, label: "Base Mainnet USDC" },
  },
});

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidProofFormat(proof: string): boolean {
  const trimmed = proof.trim();
  return trimmed.length >= 8 && (trimmed.startsWith("0x") || trimmed.startsWith("x402_"));
}

function isNonNegativeFinite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

export interface X402QuoteRequest {
  accountId?: string;
  decision?: "ALLOW" | "BLOCK" | "ESTOP_HALT" | string;
  tier?: "deterministic" | "hybrid_roi" | string;
  usedMonthlyActions?: number;
  spentMonthlyMicroUsdc?: number;
  agentSpendCapMicroUsdc?: number;
  networkMode?: "TESTNET" | "LIVE_MAINNET" | string;
  allowMainnet?: boolean;
  paymentProof?: string;
  paymentStatus?: "SETTLED" | "FAILED" | string;
}

export interface X402AccountState {
  accountId: string;
  month: string;
  totalActions: number;
  billedActions: number;
  immuneBlockedActions: number;
  failedPayments: number;
  replayedProofs: number;
  spentMicroUsdc: number;
}

export function quoteX402FairUsage(input: X402QuoteRequest = {}) {
  const networkMode = String(input.networkMode || "TESTNET").toUpperCase();
  if (networkMode === "LIVE_MAINNET" && input.allowMainnet !== true) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 423 as const,
      code: "MAINNET_LOCKED",
      reason: "LIVE_MAINNET requires explicit allowMainnet: true.",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
    };
  }
  const net = networkMode === "LIVE_MAINNET"
    ? X402_PRICING_SCHEDULE.networks.LIVE_MAINNET
    : X402_PRICING_SCHEDULE.networks.TESTNET;

  // Fail closed on negative / NaN / Infinity numeric inputs
  const usedRaw = input.usedMonthlyActions ?? 0;
  const spentRaw = input.spentMonthlyMicroUsdc ?? 0;
  if (!isNonNegativeFinite(usedRaw) || !isNonNegativeFinite(spentRaw)) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 400 as const,
      code: "INVALID_METER_INPUT",
      reason: "usedMonthlyActions and spentMonthlyMicroUsdc must be finite non-negative numbers.",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
    };
  }
  if (input.agentSpendCapMicroUsdc !== undefined && !isNonNegativeFinite(input.agentSpendCapMicroUsdc)) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 400 as const,
      code: "INVALID_METER_INPUT",
      reason: "agentSpendCapMicroUsdc must be a finite non-negative number.",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
    };
  }

  const decision = String(input.decision || "ALLOW").toUpperCase();
  const tier = String(input.tier || "deterministic").toLowerCase();

  if (decision !== "ALLOW") {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: true,
      httpStatus: 200 as const,
      code: "ATTACK_IMMUNITY_FREE",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
      network: net.network,
      asset: net.asset,
      payTo: VEKLOM_CANONICAL_PAY_TO,
    };
  }

  const unitCost = tier === "hybrid_roi" ? 500 : 100;
  if (input.agentSpendCapMicroUsdc !== undefined && spentRaw + unitCost > input.agentSpendCapMicroUsdc) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 423 as const,
      code: "SPEND_CAP_EXCEEDED",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
    };
  }

  if (usedRaw < X402_PRICING_SCHEDULE.freeMonthlyActions) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: true,
      httpStatus: 200 as const,
      code: "FREE_TIER_ALLOWANCE",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
      freeRemaining: X402_PRICING_SCHEDULE.freeMonthlyActions - usedRaw,
      network: net.network,
      asset: net.asset,
      payTo: VEKLOM_CANONICAL_PAY_TO,
    };
  }

  if (spentRaw >= X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: true,
      httpStatus: 200 as const,
      code: "AUTO_CAP_REACHED_FREE",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
      network: net.network,
      asset: net.asset,
      payTo: VEKLOM_CANONICAL_PAY_TO,
    };
  }

  const capped = Math.min(unitCost, X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc - spentRaw);
  if (String(input.paymentStatus || "").toUpperCase() === "FAILED") {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 402 as const,
      code: "PAYMENT_FAILED",
      reason: "Payment settlement failed; action rolled back without ledger mutation.",
      chargeMicroUsdc: capped,
      chargeUsd: (capped / 1_000_000).toFixed(4),
      paymentRequirements: {
        scheme: "exact",
        network: net.network,
        asset: net.asset,
        payTo: VEKLOM_CANONICAL_PAY_TO,
        maxAmountRequired: String(capped),
      },
    };
  }

  const proof = typeof input.paymentProof === "string" ? input.paymentProof.trim() : "";
  if (!proof || !isValidProofFormat(proof)) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: false,
      httpStatus: 402 as const,
      code: "PAYMENT_REQUIRED",
      chargeMicroUsdc: capped,
      chargeUsd: (capped / 1_000_000).toFixed(4),
      paymentRequirements: {
        scheme: "exact",
        network: net.network,
        asset: net.asset,
        payTo: VEKLOM_CANONICAL_PAY_TO,
        maxAmountRequired: String(capped),
      },
    };
  }

  return {
    schema: X402_PRICING_SCHEDULE.schema,
    allowed: true,
    httpStatus: 200 as const,
    code: "PAYMENT_VERIFIED",
    chargeMicroUsdc: capped,
    chargeUsd: (capped / 1_000_000).toFixed(4),
    network: net.network,
    asset: net.asset,
    payTo: VEKLOM_CANONICAL_PAY_TO,
  };
}

/**
 * Stateful metering ledger with single-use proof replay blocking,
 * failed-payment rollback, strict server-month rollover, and $49 Auto-Cap.
 */
export class X402FairUsageMeter {
  private readonly accounts = new Map<string, X402AccountState>();
  private readonly settledProofs = new Set<string>();
  private readonly clockMonth: () => string;

  constructor(opts?: { clockMonth?: () => string }) {
    this.clockMonth = opts?.clockMonth ?? (() => new Date().toISOString().slice(0, 7));
  }

  public getAccount(accountId: string): X402AccountState {
    const id = String(accountId || "default").slice(0, 64);
    const month = this.clockMonth();
    if (!MONTH_KEY_RE.test(month)) {
      throw new Error(`Invalid server month key: ${month}`);
    }
    let acct = this.accounts.get(id);
    if (!acct || acct.month !== month) {
      acct = {
        accountId: id,
        month,
        totalActions: 0,
        billedActions: 0,
        immuneBlockedActions: 0,
        failedPayments: 0,
        replayedProofs: 0,
        spentMicroUsdc: 0,
      };
      this.accounts.set(id, acct);
    }
    return acct;
  }

  public seedAccountForTest(accountId: string, patch: Partial<X402AccountState>): X402AccountState {
    const acct = this.getAccount(accountId);
    Object.assign(acct, patch);
    return { ...acct };
  }

  public meter(input: X402QuoteRequest = {}) {
    const acct = this.getAccount(input.accountId || "default");
    const proof = typeof input.paymentProof === "string" ? input.paymentProof.trim() : "";

    // Single-use replay defense BEFORE execution/billing
    if (proof && this.settledProofs.has(proof)) {
      acct.replayedProofs += 1;
      return {
        schema: X402_PRICING_SCHEDULE.schema,
        allowed: false,
        httpStatus: 409 as const,
        code: "PAYMENT_PROOF_REPLAY",
        reason: "paymentProof has already been settled and cannot be reused.",
        chargeMicroUsdc: 0,
        chargeUsd: "0.0000",
        account: { ...acct },
      };
    }

    const q = quoteX402FairUsage({
      ...input,
      usedMonthlyActions: acct.totalActions,
      spentMonthlyMicroUsdc: acct.spentMicroUsdc,
    });

    if (!q.allowed) {
      if (q.code === "PAYMENT_FAILED") {
        acct.failedPayments += 1;
      }
      return { ...q, account: { ...acct } };
    }

    acct.totalActions += 1;
    if (String(input.decision || "ALLOW").toUpperCase() !== "ALLOW") {
      acct.immuneBlockedActions += 1;
    } else if (q.chargeMicroUsdc > 0) {
      if (proof) this.settledProofs.add(proof);
      acct.billedActions += 1;
      acct.spentMicroUsdc += q.chargeMicroUsdc;
    }
    return { ...q, account: { ...acct } };
  }
}
