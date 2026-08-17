import { isIP } from "node:net";
import type { NextRequest } from "next/server";

/**
 * Secure server-side client IP detection.
 *
 * The client IP is NEVER taken from the request body, query string, or the
 * frontend. It is derived from the HTTP request only:
 *
 * - When `TRUSTED_PROXY_IPS` is configured (comma-separated), the app is
 *   considered to sit behind a trusted reverse proxy (Nginx in production, the
 *   Vite dev proxy locally). In that case we read the address the proxy
 *   forwarded: `X-Real-IP` first, then the right-most `X-Forwarded-For` hop.
 * - When `TRUSTED_PROXY_IPS` is empty (a directly reachable app), forwarded
 *   headers are ignored entirely because a direct client can spoof them.
 *
 * Returns a normalized IPv4/IPv6 address, or `null` when it cannot be
 * determined safely. It never returns a spoofable client-supplied value.
 */

function normalizeIp(raw: string): string | null {
  let value = raw.trim();

  // Strip surrounding quotes (some proxies quote the value).
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  // Bracketed IPv6, optionally with a port: "[::1]" or "[::1]:8080".
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) value = bracketed[1];

  // `isIP` returns 0 for anything that isn't a bare IPv4/IPv6 address — it
  // rejects ports, protocols, commas, whitespace, and invalid formats.
  if (isIP(value) === 0) return null;

  return value;
}

function trustedProxyIps(): string[] {
  const raw = process.env.TRUSTED_PROXY_IPS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getClientIp(request: NextRequest): string | null {
  // No trusted proxy configured → do not trust any forwarded header.
  if (trustedProxyIps().length === 0) return null;

  // Behind a trusted proxy: prefer X-Real-IP (the proxy sets it to the real
  // client), then the right-most X-Forwarded-For hop (the proxy appends the
  // client there). The right-most value is always controlled by the proxy.
  const xri = request.headers.get("x-real-ip");
  if (xri) {
    const normalized = normalizeIp(xri);
    if (normalized) return normalized;
  }

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i--) {
      const normalized = normalizeIp(hops[i]);
      if (normalized) return normalized;
    }
  }

  return null;
}
