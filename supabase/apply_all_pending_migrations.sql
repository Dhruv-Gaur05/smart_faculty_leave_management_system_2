-- ==============================================================================
-- CONSOLIDATED PENDING MIGRATIONS & RLS HARDENING
-- Run this script once in the Supabase Dashboard -> SQL Editor.
-- All statements are idempotent (safe to re-run).
-- ==============================================================================

-- 1. Extend profiles table
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS signature_url TEXT,
  ADD COLUMN IF NOT EXISTS room_number TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_employee_id ON public.profiles(employee_id);

-- 2. Harden profiles SELECT RLS (replace broad USING (true) with role/department scope)
DROP POLICY IF EXISTS "Allow authenticated users to read profiles" ON public.profiles;
CREATE POLICY "Allow authenticated users to read profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (
  id = auth.uid()
  OR get_current_user_role() = 'admin'
  OR (
    get_current_user_role() = 'hod'
    AND department_id = get_current_user_department()
  )
);

-- 3. Create academic_holidays table & seed defaults
CREATE TABLE IF NOT EXISTS public.academic_holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    date DATE NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 'gazetted' CHECK (type IN ('gazetted', 'restricted', 'vacation', 'exam')),
    description TEXT,
    academic_year TEXT NOT NULL DEFAULT '2026-2027',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_academic_holidays_date ON public.academic_holidays(date);
CREATE INDEX IF NOT EXISTS idx_academic_holidays_academic_year ON public.academic_holidays(academic_year);

ALTER TABLE public.academic_holidays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated users to read holidays" ON public.academic_holidays;
CREATE POLICY "Allow authenticated users to read holidays" ON public.academic_holidays
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow admins to manage holidays" ON public.academic_holidays;
CREATE POLICY "Allow admins to manage holidays" ON public.academic_holidays
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'hod'))
    );

INSERT INTO public.academic_holidays (title, date, type, description, academic_year) VALUES
    ('Republic Day', '2026-01-26', 'gazetted', 'National Holiday', '2026-2027'),
    ('Maha Shivratri', '2026-02-15', 'gazetted', 'University Closed', '2026-2027'),
    ('Holi', '2026-03-04', 'gazetted', 'Festival of Colours', '2026-2027'),
    ('Eid-ul-Fitr', '2026-03-21', 'gazetted', 'Islamic Festival (subject to moon sighting)', '2026-2027'),
    ('Mahavir Jayanti', '2026-04-01', 'gazetted', 'Religious Holiday', '2026-2027'),
    ('Good Friday', '2026-04-03', 'gazetted', 'Christian Religious Holiday', '2026-2027'),
    ('Buddha Purnima', '2026-05-01', 'gazetted', 'Gazetted Holiday', '2026-2027'),
    ('Summer Vacation', '2026-06-01', 'vacation', 'Annual Faculty Summer Break Begins', '2026-2027'),
    ('Independence Day', '2026-08-15', 'gazetted', 'National Celebration Day', '2026-2027'),
    ('Milad-un-Nabi', '2026-08-26', 'gazetted', 'Prophet Birthday', '2026-2027'),
    ('Mahatma Gandhi Jayanti', '2026-10-02', 'gazetted', 'National Holiday', '2026-2027'),
    ('Dussehra (Vijay Dashami)', '2026-10-20', 'gazetted', 'Festival Holiday', '2026-2027'),
    ('Diwali (Deepavali)', '2026-11-09', 'gazetted', 'Festival of Lights', '2026-2027'),
    ('Govardhan Puja', '2026-11-10', 'restricted', 'Restricted Holiday', '2026-2027'),
    ('Bhai Dooj', '2026-11-11', 'restricted', 'Restricted Holiday', '2026-2027'),
    ('Guru Nanak Jayanti', '2026-11-24', 'gazetted', 'Sikh Holiday', '2026-2027'),
    ('Christmas Day', '2026-12-25', 'gazetted', 'Christian Holiday', '2026-2027'),
    ('Winter Vacation', '2026-12-28', 'vacation', 'Annual Winter Break', '2026-2027')
ON CONFLICT (date) DO NOTHING;

-- 4. Create notifications table with hardened INSERT RLS
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('leave_applied', 'leave_approved', 'leave_rejected', 'clarification', 'info', 'system')),
    action_url TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON public.notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications" ON public.notifications
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications" ON public.notifications
    FOR UPDATE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Authorized staff or self can insert notifications" ON public.notifications;
CREATE POLICY "Authorized staff or self can insert notifications" ON public.notifications
    FOR INSERT TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'hod'))
    );
