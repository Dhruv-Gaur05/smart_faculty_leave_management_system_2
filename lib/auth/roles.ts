import { UserRole } from '@/types/database';

export const ALL_USER_ROLES: readonly UserRole[] = [
  'faculty',
  'hod',
  'principal',
  'vice_chancellor',
  'admin',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  faculty: 'Faculty',
  hod: 'HOD',
  principal: 'Principal',
  vice_chancellor: 'Vice Chancellor',
  admin: 'Admin',
};

export const ROLE_FULL_TITLES: Record<UserRole, string> = {
  faculty: 'Faculty Member',
  hod: 'Head of Department (HOD)',
  principal: 'College / University Principal',
  vice_chancellor: 'Vice Chancellor',
  admin: 'System Administrator',
};

export const ROLE_DEFAULT_DESIGNATION: Record<UserRole, string> = {
  faculty: 'Assistant Professor',
  hod: 'Head of Department',
  principal: 'Principal',
  vice_chancellor: 'Vice Chancellor',
  admin: 'System Administrator',
};

export function getDashboardPathForRole(role?: UserRole | null): string {
  switch (role) {
    case 'hod':
      return '/hod/dashboard';
    case 'principal':
      return '/principal/dashboard';
    case 'vice_chancellor':
      return '/vice-chancellor/dashboard';
    case 'admin':
      return '/admin/dashboard';
    case 'faculty':
    default:
      return '/faculty/dashboard';
  }
}

export function getReviewQueuePathForRole(role?: UserRole | null): string {
  switch (role) {
    case 'hod':
      return '/hod';
    case 'principal':
      return '/principal';
    case 'vice_chancellor':
      return '/vice-chancellor';
    case 'admin':
      return '/admin';
    default:
      return '/faculty/dashboard';
  }
}

/**
 * Institutional leave hierarchy:
 *  - Faculty -> HOD
 *  - HOD -> Principal
 *  - Principal -> Vice Chancellor
 *  - Admin oversees all tiers above everyone.
 */
export function getApproverRoleForApplicant(applicantRole?: UserRole | null): UserRole {
  switch (applicantRole) {
    case 'hod':
      return 'principal';
    case 'principal':
      return 'vice_chancellor';
    case 'vice_chancellor':
    case 'admin':
      return 'admin';
    case 'faculty':
    default:
      return 'hod';
  }
}

export function getApproverTitleForApplicant(applicantRole?: UserRole | null): string {
  switch (applicantRole) {
    case 'hod':
      return 'Principal';
    case 'principal':
      return 'Vice Chancellor';
    case 'vice_chancellor':
    case 'admin':
      return 'System Administrator';
    case 'faculty':
    default:
      return 'Head of Department (HOD)';
  }
}

export function getPendingStatusLabelForApplicantRole(
  applicantRole?: UserRole | null
): 'Pending HOD' | 'Pending Principal' | 'Pending Vice Chancellor' {
  switch (applicantRole) {
    case 'hod':
      return 'Pending Principal';
    case 'principal':
      return 'Pending Vice Chancellor';
    case 'faculty':
    default:
      return 'Pending HOD';
  }
}

export function canReviewerActOnApplicant(
  reviewerRole: UserRole,
  reviewerDeptId: string | null | undefined,
  applicantRole: UserRole,
  applicantDeptId: string | null | undefined
): boolean {
  if (reviewerRole === 'admin') return true;
  if (reviewerRole === 'vice_chancellor') return applicantRole === 'principal';
  if (reviewerRole === 'principal') return applicantRole === 'hod';
  if (reviewerRole === 'hod') {
    if (applicantRole !== 'faculty') return false;
    return !reviewerDeptId || applicantDeptId === reviewerDeptId;
  }
  return false;
}
