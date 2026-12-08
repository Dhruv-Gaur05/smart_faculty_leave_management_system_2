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
  applicantRole?: UserRole | null,
  forwardedToRole?: UserRole | null
): 'Pending HOD' | 'Pending Principal' | 'Pending Vice Chancellor' {
  const targetRole = forwardedToRole || getApproverRoleForApplicant(applicantRole);
  switch (targetRole) {
    case 'principal':
      return 'Pending Principal';
    case 'vice_chancellor':
    case 'admin':
      return 'Pending Vice Chancellor';
    case 'hod':
    default:
      return 'Pending HOD';
  }
}

export const ROLE_RANK: Record<UserRole, number> = {
  faculty: 1,
  hod: 2,
  principal: 3,
  vice_chancellor: 4,
  admin: 5,
};

/**
 * Returns valid higher-rank roles a reviewer may transfer/escalate a leave application to.
 */
export function getTransferTargetsForRole(reviewerRole: UserRole): UserRole[] {
  switch (reviewerRole) {
    case 'hod':
      return ['principal', 'vice_chancellor'];
    case 'principal':
      return ['vice_chancellor'];
    default:
      return [];
  }
}

/**
 * Returns lower-rank reviewing tiers between applicant and final approver
 * that should be notified when a higher rank approves an escalated leave.
 */
export function getLowerReviewerRolesBetween(
  approverRole: UserRole,
  applicantRole: UserRole
): UserRole[] {
  const approverRank = ROLE_RANK[approverRole] ?? 1;
  const applicantRank = ROLE_RANK[applicantRole] ?? 1;
  const tiers: UserRole[] = ['hod', 'principal', 'vice_chancellor'];
  return tiers.filter((tier) => {
    const tierRank = ROLE_RANK[tier];
    return tierRank > applicantRank && tierRank < approverRank;
  });
}

export function canReviewerActOnApplicant(
  reviewerRole: UserRole,
  reviewerDeptId: string | null | undefined,
  applicantRole: UserRole,
  applicantDeptId: string | null | undefined,
  forwardedToRole?: UserRole | null
): boolean {
  if (reviewerRole === 'admin') return true;

  if (forwardedToRole) {
    if (reviewerRole === forwardedToRole) {
      if (reviewerRole === 'hod' && reviewerDeptId && applicantDeptId !== reviewerDeptId) {
        return false;
      }
      return true;
    }
    return false;
  }

  if (reviewerRole === 'vice_chancellor') return applicantRole === 'principal';
  if (reviewerRole === 'principal') return applicantRole === 'hod';
  if (reviewerRole === 'hod') {
    if (applicantRole !== 'faculty') return false;
    return !reviewerDeptId || applicantDeptId === reviewerDeptId;
  }
  return false;
}

/**
 * Determines whether a reviewer can view an application in their queue
 * (either directly assigned to them OR previously under their jurisdiction and forwarded higher).
 */
export function canReviewerViewLeave(
  reviewerRole: UserRole,
  reviewerDeptId: string | null | undefined,
  applicantRole: UserRole,
  applicantDeptId: string | null | undefined,
  forwardedToRole?: UserRole | null,
  transferRolesInvolved: UserRole[] = []
): boolean {
  if (reviewerRole === 'admin') return true;
  if (canReviewerActOnApplicant(reviewerRole, reviewerDeptId, applicantRole, applicantDeptId, forwardedToRole)) {
    return true;
  }
  if (transferRolesInvolved.includes(reviewerRole)) {
    if (reviewerRole === 'hod' && reviewerDeptId && applicantDeptId !== reviewerDeptId) {
      return false;
    }
    return true;
  }
  // HOD retains read-only visibility of department faculty applications even after transferring higher
  if (reviewerRole === 'hod' && applicantRole === 'faculty') {
    return !reviewerDeptId || applicantDeptId === reviewerDeptId;
  }
  // Principal retains read-only visibility of HOD applications even after transferring to VC
  if (reviewerRole === 'principal' && applicantRole === 'hod') {
    return true;
  }
  return false;
}
