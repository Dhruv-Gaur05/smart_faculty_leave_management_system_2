-- ==============================================================================
-- HIERARCHY ROLES MIGRATION: Principal & Vice Chancellor
-- Hierarchy:
--   Faculty -> HOD -> Principal -> Vice Chancellor
--   Admin sits above all roles.
-- Run this idempotent script in Supabase Dashboard -> SQL Editor.
-- ==============================================================================

-- 1. Expand public.profiles role CHECK constraint to include principal & vice_chancellor
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('faculty', 'hod', 'principal', 'vice_chancellor', 'admin'));

-- 2. Update profiles SELECT RLS policy so Principal & Vice Chancellor can view personnel
DROP POLICY IF EXISTS "Allow authenticated users to read profiles" ON public.profiles;
CREATE POLICY "Allow authenticated users to read profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (
  id = auth.uid()
  OR get_current_user_role() IN ('admin', 'principal', 'vice_chancellor')
  OR (
    get_current_user_role() = 'hod'
    AND department_id = get_current_user_department()
  )
);

-- 3. Update leave_applications SELECT RLS policy for hierarchy visibility
DROP POLICY IF EXISTS "Allow viewing leave applications based on role" ON public.leave_applications;
CREATE POLICY "Allow viewing leave applications based on role"
ON public.leave_applications FOR SELECT
TO authenticated
USING (
  faculty_id = auth.uid()
  OR get_current_user_role() = 'admin'
  OR (
    get_current_user_role() = 'vice_chancellor'
    AND faculty_id IN (SELECT id FROM public.profiles WHERE role = 'principal')
  )
  OR (
    get_current_user_role() = 'principal'
    AND faculty_id IN (SELECT id FROM public.profiles WHERE role = 'hod')
  )
  OR (
    get_current_user_role() = 'hod'
    AND faculty_id IN (
      SELECT id FROM public.profiles
      WHERE role = 'faculty' AND department_id = get_current_user_department()
    )
  )
);

-- 4. Update leave_applications UPDATE RLS policy for hierarchy approvals
DROP POLICY IF EXISTS "Allow updating leave applications" ON public.leave_applications;
CREATE POLICY "Allow updating leave applications"
ON public.leave_applications FOR UPDATE
TO authenticated
USING (
  (faculty_id = auth.uid() AND status IN ('pending', 'clarification'))
  OR get_current_user_role() = 'admin'
  OR (
    get_current_user_role() = 'vice_chancellor'
    AND faculty_id IN (SELECT id FROM public.profiles WHERE role = 'principal')
  )
  OR (
    get_current_user_role() = 'principal'
    AND faculty_id IN (SELECT id FROM public.profiles WHERE role = 'hod')
  )
  OR (
    get_current_user_role() = 'hod'
    AND faculty_id IN (
      SELECT id FROM public.profiles
      WHERE role = 'faculty' AND department_id = get_current_user_department()
    )
  )
)
WITH CHECK (
  (faculty_id = auth.uid() AND status IN ('pending', 'clarification'))
  OR get_current_user_role() IN ('hod', 'principal', 'vice_chancellor', 'admin')
);

-- 5. Update approvals RLS policies for HOD, Principal, Vice Chancellor, Admin & Applicant Clarification
DROP POLICY IF EXISTS "Allow reading approvals" ON public.approvals;
CREATE POLICY "Allow reading approvals"
ON public.approvals FOR SELECT
TO authenticated
USING (
  leave_id IN (SELECT id FROM public.leave_applications WHERE faculty_id = auth.uid())
  OR get_current_user_role() IN ('hod', 'principal', 'vice_chancellor', 'admin')
);

DROP POLICY IF EXISTS "Allow HOD and Admin to insert approvals" ON public.approvals;
CREATE POLICY "Allow HOD and Admin to insert approvals"
ON public.approvals FOR INSERT
TO authenticated
WITH CHECK (
  approver_id = auth.uid()
  AND (
    get_current_user_role() IN ('hod', 'principal', 'vice_chancellor', 'admin')
    OR leave_id IN (SELECT id FROM public.leave_applications WHERE faculty_id = auth.uid())
  )
);

-- 6. Allow Principal & Vice Chancellor to also read/insert notifications & manage calendar if table exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    EXECUTE 'DROP POLICY IF EXISTS "Authorized staff or self can insert notifications" ON public.notifications';
    EXECUTE 'CREATE POLICY "Authorized staff or self can insert notifications" ON public.notifications FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN (''admin'', ''vice_chancellor'', ''principal'', ''hod'')))';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'academic_holidays') THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow admins to manage holidays" ON public.academic_holidays';
    EXECUTE 'CREATE POLICY "Allow admins to manage holidays" ON public.academic_holidays FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN (''admin'', ''vice_chancellor'', ''principal'', ''hod'')))';
  END IF;
END $$;
