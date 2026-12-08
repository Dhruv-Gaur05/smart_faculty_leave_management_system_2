import fs from 'fs';
import path from 'path';
import type { LeaveApplicationStatus, UserRole } from '@/types/database';
import type { LeaveTransferEntry } from '@/types';

const TRANSFERS_FILE_PATH = path.join(process.cwd(), 'data', 'leave_transfers.json');

export interface ExecutiveAuditEntry {
  action: string;
  remarks: string;
  action_time: string;
  byUserId: string;
  byRole: UserRole;
  byName: string;
}

export interface LeaveWorkflowState {
  leaveId: string;
  forwardedToRole: UserRole | null;
  transferHistory: LeaveTransferEntry[];
  executiveAudit: ExecutiveAuditEntry[];
}

export interface ExecutiveDemoLeaveRecord {
  id: string;
  faculty_id: string;
  faculty_name: string;
  faculty_email: string;
  employee_id: string;
  designation: string;
  department_id: string | null;
  department_name: string;
  applicant_role: UserRole;
  leave_type_id: string;
  leave_type_name: string;
  from_date: string;
  to_date: string;
  days: number;
  reason: string;
  contact_during_leave: string | null;
  status: LeaveApplicationStatus;
  submitted_at: string;
  updated_at: string;
}

interface TransferStoreFile {
  transfers: Record<string, LeaveWorkflowState>;
  executiveLeaves: ExecutiveDemoLeaveRecord[];
}

function readStore(): TransferStoreFile {
  try {
    if (fs.existsSync(TRANSFERS_FILE_PATH)) {
      const raw = fs.readFileSync(TRANSFERS_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<TransferStoreFile>;
      return {
        transfers: parsed.transfers && typeof parsed.transfers === 'object' ? parsed.transfers : {},
        executiveLeaves: Array.isArray(parsed.executiveLeaves) ? parsed.executiveLeaves : [],
      };
    }
  } catch (err) {
    console.warn('Error reading leave transfers store:', err);
  }
  return { transfers: {}, executiveLeaves: [] };
}

function writeStore(store: TransferStoreFile) {
  try {
    const dir = path.dirname(TRANSFERS_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(TRANSFERS_FILE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing leave transfers store:', err);
  }
}

export function getAllLeaveWorkflowStates(): Record<string, LeaveWorkflowState> {
  return readStore().transfers;
}

export function getLeaveWorkflowState(leaveId: string): LeaveWorkflowState | null {
  return readStore().transfers[leaveId] ?? null;
}

export function recordLeaveTransferState(params: {
  leaveId: string;
  fromRole: UserRole;
  toRole: UserRole;
  byUserId: string;
  byName: string;
  byEmail: string;
  remarks?: string;
}): LeaveWorkflowState {
  const store = readStore();
  const existing = store.transfers[params.leaveId] || {
    leaveId: params.leaveId,
    forwardedToRole: null,
    transferHistory: [],
    executiveAudit: [],
  };

  const nowIso = new Date().toISOString();
  const transferEntry: LeaveTransferEntry = {
    fromRole: params.fromRole,
    toRole: params.toRole,
    byUserId: params.byUserId,
    byName: params.byName,
    byEmail: params.byEmail,
    remarks: params.remarks,
    transferredAt: nowIso,
  };

  const auditEntry: ExecutiveAuditEntry = {
    action: `transferred_to_${params.toRole}`,
    remarks:
      params.remarks ||
      `Application transferred higher from ${params.fromRole.toUpperCase()} to ${params.toRole.replace('_', ' ').toUpperCase()}.`,
    action_time: nowIso,
    byUserId: params.byUserId,
    byRole: params.fromRole,
    byName: params.byName,
  };

  const updated: LeaveWorkflowState = {
    leaveId: params.leaveId,
    forwardedToRole: params.toRole,
    transferHistory: [...existing.transferHistory, transferEntry],
    executiveAudit: [...existing.executiveAudit, auditEntry],
  };

  store.transfers[params.leaveId] = updated;
  writeStore(store);
  return updated;
}

export function recordLeaveAuditAndClearEscalationIfFinal(params: {
  leaveId: string;
  action: LeaveApplicationStatus;
  byUserId: string;
  byRole: UserRole;
  byName: string;
  remarks: string;
  keepActiveEscalationTarget?: boolean;
}): LeaveWorkflowState {
  const store = readStore();
  const existing = store.transfers[params.leaveId] || {
    leaveId: params.leaveId,
    forwardedToRole: null,
    transferHistory: [],
    executiveAudit: [],
  };

  const updated: LeaveWorkflowState = {
    leaveId: params.leaveId,
    forwardedToRole: params.keepActiveEscalationTarget ? existing.forwardedToRole : existing.forwardedToRole,
    transferHistory: existing.transferHistory,
    executiveAudit: [
      ...existing.executiveAudit,
      {
        action: params.action,
        remarks: params.remarks,
        action_time: new Date().toISOString(),
        byUserId: params.byUserId,
        byRole: params.byRole,
        byName: params.byName,
      },
    ],
  };

  store.transfers[params.leaveId] = updated;
  writeStore(store);
  return updated;
}

export function getExecutiveDemoLeaves(facultyId?: string): ExecutiveDemoLeaveRecord[] {
  const all = readStore().executiveLeaves;
  if (!facultyId) return all;
  return all.filter((l) => l.faculty_id === facultyId);
}

export function saveExecutiveDemoLeave(record: ExecutiveDemoLeaveRecord): ExecutiveDemoLeaveRecord {
  const store = readStore();
  store.executiveLeaves.unshift(record);
  writeStore(store);
  return record;
}

export function updateExecutiveDemoLeaveStatus(
  leaveId: string,
  status: LeaveApplicationStatus
): ExecutiveDemoLeaveRecord | null {
  const store = readStore();
  const target = store.executiveLeaves.find((l) => l.id === leaveId);
  if (!target) return null;
  target.status = status;
  target.updated_at = new Date().toISOString();
  writeStore(store);
  return target;
}
