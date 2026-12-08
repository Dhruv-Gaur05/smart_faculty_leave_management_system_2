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
  const all = readFallbackProfiles();
  const fallbackMatch = all.find(
    (p) => p.id === identifier || p.email.toLowerCase() === identifier.toLowerCase()
  );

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
        const dbProf = data as Profile;
        // Merge fallback extended fields when extended SQL columns are not yet present in Supabase
        if (fallbackMatch) {
          return {
            ...fallbackMatch,
            ...dbProf,
            phone: dbProf.phone ?? fallbackMatch.phone ?? null,
            avatar_url: dbProf.avatar_url ?? fallbackMatch.avatar_url ?? null,
            signature_url: dbProf.signature_url ?? fallbackMatch.signature_url ?? null,
            room_number: dbProf.room_number ?? fallbackMatch.room_number ?? null,
            emergency_contact: dbProf.emergency_contact ?? fallbackMatch.emergency_contact ?? null,
          };
        }
        return dbProf;
      }
    } catch (err) {
      console.warn('Error fetching profile from Supabase:', err);
    }
  }

  return fallbackMatch || null;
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
      const isMissingColumn =
        error.message.includes('column') || error.message.includes('schema cache');
      if (isMissingColumn) {
        console.warn(
          'Extended profile columns missing in Supabase schema cache; persisting base name in DB and extended fields in local fallback:',
          error.message
        );
        if (updates.name !== undefined) {
          const { data: baseData } = await client
            .from('profiles')
            .update({ name: updates.name })
            .eq('id', userId)
            .select()
            .maybeSingle();
          if (baseData) {
            updatedRecord = baseData as Profile;
          }
        }
      } else {
        console.error('Supabase saveProfileDetails error:', error);
        throw new Error(error.message);
      }
    } else if (data) {
      updatedRecord = data as Profile;
    }
  }

  // 2. Always sync with fallback local store
  const all = readFallbackProfiles();
  const idx = all.findIndex(
    (p) => p.id === userId || (updates.email && p.email.toLowerCase() === updates.email.toLowerCase())
  );

  if (idx >= 0) {
    all[idx] = {
      ...all[idx],
      ...(updatedRecord || {}),
      ...updates,
      id: all[idx].id,
      email: (updatedRecord?.email || all[idx].email),
      role: (updatedRecord?.role || all[idx].role),
      employee_id: (updatedRecord?.employee_id || all[idx].employee_id),
    };
    writeFallbackProfiles(all);
    return all[idx];
  } else {
    const newP: Profile = {
      id: userId,
      employee_id: updatedRecord?.employee_id || updates.employee_id || `BTU-${Date.now().toString().slice(-4)}`,
      name: updatedRecord?.name || updates.name || 'University Faculty Member',
      email: updatedRecord?.email || updates.email || '',
      role: updatedRecord?.role || updates.role || 'faculty',
      department_id: updatedRecord?.department_id ?? updates.department_id ?? null,
      designation: updatedRecord?.designation || updates.designation || 'Academic Staff',
      phone: updates.phone ?? updatedRecord?.phone ?? null,
      avatar_url: updates.avatar_url ?? updatedRecord?.avatar_url ?? null,
      signature_url: updates.signature_url ?? updatedRecord?.signature_url ?? null,
      room_number: updates.room_number ?? updatedRecord?.room_number ?? null,
      emergency_contact: updates.emergency_contact ?? updatedRecord?.emergency_contact ?? null,
      created_at: updatedRecord?.created_at || new Date().toISOString(),
    };
    all.push(newP);
    writeFallbackProfiles(all);
    return newP;
  }
}
