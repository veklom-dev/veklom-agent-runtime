/**
 * Exact statistical utilities for F-distribution variance anomaly testing.
 * Uses Lanczos log-gamma approximation + Lentz's continued fraction for the
 * regularized incomplete beta function I_x(a, b).
 */

const LANCZOS_COEFFS = [
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

export function logGamma(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < LANCZOS_COEFFS.length; i++) {
    x += LANCZOS_COEFFS[i] / (shifted + i + 1);
  }
  const t = shifted + LANCZOS_COEFFS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(x: number, a: number, b: number): number {
  const maxIter = 200;
  const eps = 3.0e-7;
  const fpMin = 1.0e-30;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;

  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }

  return h;
}

export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );

  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaContinuedFraction(x, a, b)) / a;
  }
  return 1 - (bt * betaContinuedFraction(1 - x, b, a)) / b;
}

/**
 * Exact upper-tail p-value P(F >= fStat) for F(df1, df2).
 */
export function fDistributionUpperTailP(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0) return 1;
  if (df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  const p = regularizedIncompleteBeta(x, df2 / 2, df1 / 2);
  return Math.max(0, Math.min(1, p));
}

/**
 * Exact F-distribution probability density function f(x; df1, df2).
 */
export function fDistributionPdf(x: number, df1: number, df2: number): number {
  if (x <= 0 || df1 <= 0 || df2 <= 0) return 0;
  const half1 = df1 / 2;
  const half2 = df2 / 2;
  const logNum =
    half1 * Math.log(df1) +
    half2 * Math.log(df2) +
    (half1 - 1) * Math.log(x) -
    (half1 + half2) * Math.log(df1 * x + df2);
  const logBeta = logGamma(half1) + logGamma(half2) - logGamma(half1 + half2);
  const val = Math.exp(logNum - logBeta);
  return Number.isFinite(val) ? val : 0;
}

/**
 * Exact upper-tail critical value F_crit where P(F >= F_crit) = alpha.
 */
export function fDistributionCriticalValue(alpha: number, df1: number, df2: number): number {
  const safeAlpha = Math.max(1e-6, Math.min(0.5, alpha));
  let low = 0.01;
  let high = 50;

  while (fDistributionUpperTailP(high, df1, df2) > safeAlpha && high < 10000) {
    high *= 2;
  }

  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    const p = fDistributionUpperTailP(mid, df1, df2);
    if (p > safeAlpha) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return Number(((low + high) / 2).toFixed(4));
}

export interface FTestResult {
  mean: number;
  variance: number;
  fStat: number;
  fCritical: number;
  pValue: number;
  df1: number;
  df2: number;
  state: 'healthy' | 'warning' | 'anomaly';
}

export function runExactFTest(
  samples: number[],
  baselineVariance: number,
  alpha: number,
  df2: number = 19
): FTestResult {
  const n = samples.length;
  const safeAlpha = alpha > 0 && alpha < 1 ? alpha : 0.05;
  const safeBaseVar = Math.max(1e-6, baselineVariance);

  if (n < 2) {
    const fCritical = fDistributionCriticalValue(safeAlpha, 1, df2);
    return {
      mean: samples[0] ?? 0,
      variance: 0,
      fStat: 0,
      fCritical,
      pValue: 1,
      df1: 1,
      df2,
      state: 'healthy',
    };
  }

  const df1 = n - 1;
  const mean = samples.reduce((acc, v) => acc + v, 0) / n;
  const variance = samples.reduce((acc, v) => acc + (v - mean) ** 2, 0) / df1;
  const fStat = variance / safeBaseVar;
  const fCritical = fDistributionCriticalValue(safeAlpha, df1, df2);
  const pValue = fDistributionUpperTailP(fStat, df1, df2);

  let state: 'healthy' | 'warning' | 'anomaly' = 'healthy';
  if (fStat >= fCritical || pValue <= safeAlpha) {
    state = 'anomaly';
  } else if (fStat >= fCritical * 0.7) {
    state = 'warning';
  }

  return {
    mean: Number(mean.toFixed(4)),
    variance: Number(variance.toFixed(4)),
    fStat: Number(fStat.toFixed(4)),
    fCritical: Number(fCritical.toFixed(4)),
    pValue: Number(pValue.toFixed(6)),
    df1,
    df2,
    state,
  };
}
