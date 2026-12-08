import { createHmac, timingSafeEqual } from 'crypto';
import type { Profile, UserRole } from '@/types/database';

export const TEST_TOKEN_PREFIX = 'btu-test-v1.';
export const QUICK_TEST_PASSWORD = 'password123';

const VALID_ROLES: UserRole[] = [
  'faculty',
  'hod',
  'principal',
  'vice_chancellor',
  'admin',
];

const QUICK_TEST_PROFILES: Record<string, Profile> = {
  'faculty@university.edu': {
    id: 'demo-faculty-001',
    employee_id: 'FAC-2026-042',
    name: 'Dr. Rajesh Sharma',
    email: 'faculty@university.edu',
    department_id: 'dept-cse-001',
    designation: 'Assistant Professor',
    role: 'faculty',
    created_at: new Date('2026-01-01T00:00:00Z').toISOString(),
  },
  'hod@university.edu': {
    id: 'demo-hod-001',
    employee_id: 'HOD-CSE-001',
    name: 'Prof. Ananya Sen',
    email: 'hod@university.edu',
    department_id: 'dept-cse-001',
    designation: 'Head of Department',
    role: 'hod',
    created_at: new Date('2026-01-01T00:00:00Z').toISOString(),
  },
  'principal@university.edu': {
    id: 'demo-principal-001',
    employee_id: 'PRI-2026-001',
    name: 'Prof. Mahendra Singh',
    email: 'principal@university.edu',
    department_id: null,
    designation: 'Principal',
    role: 'principal',
    created_at: new Date('2026-01-01T00:00:00Z').toISOString(),
  },
  'vc@university.edu': {
    id: 'demo-vc-001',
    employee_id: 'VC-2026-001',
    name: 'Prof. Kailashnath Verma',
    email: 'vc@university.edu',
    department_id: null,
    designation: 'Vice Chancellor',
    role: 'vice_chancellor',
    created_at: new Date('2026-01-01T00:00:00Z').toISOString(),
  },
  'admin@university.edu': {
    id: 'demo-admin-001',
    employee_id: 'ADM-2026-001',
    name: 'Dr. Vikramaditya Rao',
    email: 'admin@university.edu',
    department_id: null,
    designation: 'University System Administrator',
    role: 'admin',
    created_at: new Date('2026-01-01T00:00:00Z').toISOString(),
  },
};

/**
 * Temporary testing & checking auth fallback toggle.
 * Keep active during testing until explicitly requested to disable.
 */
export function isQuickTestAuthEnabled(): boolean {
  return process.env.DISABLE_QUICK_TEST_AUTH !== 'true';
}

export function getQuickTestProfile(email: string): Profile | null {
  const normalized = email.trim().toLowerCase();
  return QUICK_TEST_PROFILES[normalized] ?? null;
}

export function getQuickTestProfileByRole(role: UserRole): Profile | null {
  return Object.values(QUICK_TEST_PROFILES).find((p) => p.role === role) ?? null;
}

function getSigningSecret(): string {
  const raw =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.QUICK_TEST_SESSION_SECRET ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'btu-portal-quick-test-fallback-secret';
  return `btu-quick-test-v1:${raw}`;
}

interface TestTokenPayload {
  profile: Profile;
  iat: number;
  exp: number;
}

export function signTestSessionToken(profile: Profile, ttlMs = 24 * 60 * 60 * 1000): string {
  const now = Date.now();
  const payload: TestTokenPayload = {
    profile,
    iat: now,
    exp: now + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  return `${TEST_TOKEN_PREFIX}${encodedPayload}.${signature}`;
}

export function verifyTestSessionToken(
  token: string
): { userId: string; email: string; profile: Profile } | null {
  if (!isQuickTestAuthEnabled()) return null;
  if (!token || !token.startsWith(TEST_TOKEN_PREFIX)) return null;

  const rest = token.slice(TEST_TOKEN_PREFIX.length);
  const dotIndex = rest.indexOf('.');
  if (dotIndex <= 0) return null;

  const encodedPayload = rest.slice(0, dotIndex);
  const providedSig = rest.slice(dotIndex + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TestTokenPayload;

    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }

    const p = parsed.profile;
    if (!p || typeof p.id !== 'string' || typeof p.email !== 'string' || !VALID_ROLES.includes(p.role)) {
      return null;
    }

    return {
      userId: p.id,
      email: p.email,
      profile: p,
    };
  } catch {
    return null;
  }
}
