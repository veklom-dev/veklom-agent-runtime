import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';

/**
 * Constant-time string comparison to protect API key verification.
 */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, private,
 * link-local, multicast, or cloud metadata address spaces.
 */
export function isBlockedIpAddress(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local / metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // link-local
    }
    if (normalized.startsWith('::ffff:')) {
      return isBlockedIpAddress(normalized.slice('::ffff:'.length));
    }
    return false;
  }

  return true;
}

export interface ValidatedWebhookTarget {
  url: string;
}

/**
 * Validates outbound webhook URLs against SSRF and optional host allowlists.
 */
export async function validateOutboundWebhookUrl(rawUrl: string): Promise<ValidatedWebhookTarget> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Missing webhook target URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid webhook URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// webhook URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Webhook URLs must not contain embedded credentials.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Local and internal hostnames are blocked for outbound webhooks.');
  }

  const allowlistRaw = process.env.WEBHOOK_ALLOWLIST_HOSTS || '';
  const allowlist = allowlistRaw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length > 0) {
    const allowed = allowlist.some((entry) => host === entry || host.endsWith(`.${entry}`));
    if (!allowed) {
      throw new Error(`Webhook host "${host}" is not in WEBHOOK_ALLOWLIST_HOSTS.`);
    }
  }

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error('Private or loopback IP webhook destinations are blocked.');
    }
    return { url: parsed.toString() };
  }

  // Resolve DNS records to block private/metadata IP resolution
  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new Error('Could not resolve webhook hostname.');
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        throw new Error('Resolved webhook destination IP is not permitted.');
      }
    }
  } catch (err: any) {
    throw new Error(err?.message || 'Unable to verify webhook host DNS.');
  }

  return { url: parsed.toString() };
}

/**
 * Truncates and sanitizes incoming text fields to match blueprint size limits.
 */
export function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

/**
 * Validates simple identifier strings.
 */
export function sanitizeId(val: unknown, fallbackPrefix = 'id'): string {
  const str = typeof val === 'string' ? val.trim() : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64);
  if (cleaned.length >= 2) return cleaned;
  return `${fallbackPrefix}_${crypto.randomBytes(4).toString('hex')}`;
}
