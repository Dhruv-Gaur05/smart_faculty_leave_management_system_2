import { NextRequest, NextResponse } from 'next/server';

interface RateLimitEntry {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __btuRateLimitStore?: Map<string, RateLimitEntry>;
};

const rateLimitStore =
  globalForRateLimit.__btuRateLimitStore ?? new Map<string, RateLimitEntry>();
globalForRateLimit.__btuRateLimitStore = rateLimitStore;

/**
 * Extracts best-effort caller IP for rate limiting buckets.
 */
export function getClientIdentifier(req: NextRequest | Request, fallbackId?: string): string {
  if (fallbackId) return fallbackId;
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'local-client';
}

/**
 * Sliding-window in-memory rate limiter.
 * Returns null if permitted, or a 429 NextResponse if limit is exceeded.
 */
export function applyRateLimit(
  req: NextRequest | Request,
  options: {
    scope: string;
    maxRequests: number;
    windowMs: number;
    subjectKey?: string;
  }
): NextResponse | null {
  const now = Date.now();
  const windowStart = now - options.windowMs;
  const key = `${options.scope}:${getClientIdentifier(req, options.subjectKey)}`;

  const existing = rateLimitStore.get(key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];

  if (recent.length >= options.maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    rateLimitStore.set(key, { timestamps: recent });

    return NextResponse.json(
      {
        success: false,
        error: `Too many requests. Please retry after ${retryAfterSec} second(s).`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSec),
          'X-RateLimit-Limit': String(options.maxRequests),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  recent.push(now);
  rateLimitStore.set(key, { timestamps: recent });

  // Prevent unbounded growth on long-lived servers
  if (rateLimitStore.size > 5000) {
    for (const [entryKey, entry] of rateLimitStore.entries()) {
      const active = entry.timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        rateLimitStore.delete(entryKey);
      }
    }
  }

  return null;
}
