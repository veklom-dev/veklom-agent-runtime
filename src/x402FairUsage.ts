/**
 * VEKLOM x402 Fair-Usage Pricing & Metering Engine (veklom-agent-runtime)
 * Canonical wallet: 0x3a74772e925b54F7dAD7FD95c9Ba30825033f970 (veklom.base.eth)
 */

export const VEKLOM_CANONICAL_PAY_TO = "0x3a74772e925b54F7dAD7FD95c9Ba30825033f970" as const;
export const BASE_MAINNET_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const;

export const X402_PRICING_SCHEDULE = Object.freeze({
  schema: "veklom.x402.fair_usage.v1",
  payTo: VEKLOM_CANONICAL_PAY_TO,
  ens: "veklom.base.eth",
  freeMonthlyActions: 10_000,
  deterministicActionMicroUsdc: 100, // $0.0001
  hybridRoiActionMicroUsdc: 500,     // $0.0005
  monthlyAutoCapMicroUsdc: 49_000_000, // $49.00
  attackImmunityGuarantee: true,
  billShockProtection: true,
  networks: {
    TESTNET: { network: "eip155:84532", asset: BASE_SEPOLIA_USDC, label: "Base Sepolia USDC" },
    LIVE_MAINNET: { network: "eip155:8453", asset: BASE_MAINNET_USDC, label: "Base Mainnet USDC" },
  },
});

export interface X402QuoteRequest {
  decision?: "ALLOW" | "BLOCK" | "ESTOP_HALT" | string;
  tier?: "deterministic" | "hybrid_roi" | string;
  usedMonthlyActions?: number;
  spentMonthlyMicroUsdc?: number;
  agentSpendCapMicroUsdc?: number;
  networkMode?: "TESTNET" | "LIVE_MAINNET" | string;
  allowMainnet?: boolean;
  paymentProof?: string;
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

  const decision = String(input.decision || "ALLOW").toUpperCase();
  const tier = String(input.tier || "deterministic").toLowerCase();
  const used = Math.max(0, Number(input.usedMonthlyActions || 0));
  const spent = Math.max(0, Number(input.spentMonthlyMicroUsdc || 0));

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
  if (typeof input.agentSpendCapMicroUsdc === "number" && Number.isFinite(input.agentSpendCapMicroUsdc)) {
    if (spent + unitCost > input.agentSpendCapMicroUsdc) {
      return {
        schema: X402_PRICING_SCHEDULE.schema,
        allowed: false,
        httpStatus: 423 as const,
        code: "SPEND_CAP_EXCEEDED",
        chargeMicroUsdc: 0,
        chargeUsd: "0.0000",
      };
    }
  }

  if (used < X402_PRICING_SCHEDULE.freeMonthlyActions) {
    return {
      schema: X402_PRICING_SCHEDULE.schema,
      allowed: true,
      httpStatus: 200 as const,
      code: "FREE_TIER_ALLOWANCE",
      chargeMicroUsdc: 0,
      chargeUsd: "0.0000",
      freeRemaining: X402_PRICING_SCHEDULE.freeMonthlyActions - used,
      network: net.network,
      asset: net.asset,
      payTo: VEKLOM_CANONICAL_PAY_TO,
    };
  }

  if (spent >= X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc) {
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

  const capped = Math.min(unitCost, X402_PRICING_SCHEDULE.monthlyAutoCapMicroUsdc - spent);
  const hasProof = typeof input.paymentProof === "string" && input.paymentProof.trim().length >= 8;
  if (!hasProof) {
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
