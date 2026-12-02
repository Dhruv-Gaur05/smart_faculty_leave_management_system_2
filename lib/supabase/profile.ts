import fs from 'fs';
import path from 'path';
import { Profile } from '@/types/database';
import { isServiceRoleConfigured } from '@/lib/supabase/server-admin';

const DATA_FILE = path.join(process.cwd(), 'data', 'profiles.json');
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readFallbackProfiles(): Profile[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('Could not read fallback profiles:', e);
  }
  return [];
}

function writeFallbackProfiles(profiles: Profile[]): void {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(profiles, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Could not write fallback profiles:', e);
  }
}

/**
 * Fetch profile by user ID or email
 */
export async function fetchProfileByIdOrEmail(identifier: string): Promise<Profile | null> {
  // 1. Try Supabase when service role is configured
  if (isServiceRoleConfigured()) {
    try {
      const { getSupabaseAdminClient } = await import('@/lib/supabase/server-admin');
      const client = getSupabaseAdminClient();
      const isUuid = UUID_REGEX.test(identifier.trim());
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq(isUuid ? 'id' : 'email', isUuid ? identifier.trim() : identifier.trim().toLowerCase())
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        return data as Profile;
      }
    } catch (err) {
      console.warn('Error fetching profile from Supabase:', err);
    }
  }

  // 2. Fallback store
  const all = readFallbackProfiles();
  const match = all.find((p) => p.id === identifier || p.email.toLowerCase() === identifier.toLowerCase());
  return match || null;
}

/**
 * Update user profile details (avatar, signature, phone, room, emergency contact)
 */
export async function saveProfileDetails(
  userId: string,
  updates: Partial<Profile>
): Promise<Profile> {
  let updatedRecord: Profile | null = null;

  // 1. Update in Supabase when service role is configured
  if (isServiceRoleConfigured()) {
    const { getSupabaseAdminClient } = await import('@/lib/supabase/server-admin');
    const client = getSupabaseAdminClient();
    const dbPayload: Record<string, unknown> = {};
    if (updates.name !== undefined) dbPayload.name = updates.name;
    if (updates.phone !== undefined) dbPayload.phone = updates.phone;
    if (updates.avatar_url !== undefined) dbPayload.avatar_url = updates.avatar_url;
    if (updates.signature_url !== undefined) dbPayload.signature_url = updates.signature_url;
    if (updates.room_number !== undefined) dbPayload.room_number = updates.room_number;
    if (updates.emergency_contact !== undefined) dbPayload.emergency_contact = updates.emergency_contact;

    const { data, error } = await client
      .from('profiles')
      .update(dbPayload)
      .eq('id', userId)
      .select()
      .maybeSingle();

    if (error) {
      console.error('Supabase saveProfileDetails error:', error);
      throw new Error(
        error.message.includes('column')
          ? `Database schema needs profiles_extended.sql migration: ${error.message}`
          : error.message
      );
    }

    if (data) {
      updatedRecord = data as Profile;
    }
  }

  // 2. Always sync with fallback local store
  const all = readFallbackProfiles();
  const idx = all.findIndex((p) => p.id === userId || (updates.email && p.email.toLowerCase() === updates.email.toLowerCase()));

  if (idx >= 0) {
    all[idx] = {
      ...all[idx],
      ...updates,
      id: all[idx].id,
      email: all[idx].email,
      role: all[idx].role,
      employee_id: all[idx].employee_id,
    };
    writeFallbackProfiles(all);
    return updatedRecord || all[idx];
  } else {
    const newP: Profile = {
      id: userId,
      employee_id: updates.employee_id || `BTU-${Date.now().toString().slice(-4)}`,
      name: updates.name || 'University Faculty Member',
      email: updates.email || '',
      role: updates.role || 'faculty',
      department_id: updates.department_id || null,
      designation: updates.designation || 'Academic Staff',
      phone: updates.phone || null,
      avatar_url: updates.avatar_url || null,
      signature_url: updates.signature_url || null,
      room_number: updates.room_number || null,
      emergency_contact: updates.emergency_contact || null,
      created_at: new Date().toISOString(),
    };
    all.push(newP);
    writeFallbackProfiles(all);
    return updatedRecord || newP;
  }
}
