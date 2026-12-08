'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Sidebar } from '@/components/layout/Sidebar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { LeaveReportManager } from '@/components/reports/LeaveReportManager';
import { LeaveSanctionOrderModal } from '@/components/leave/LeaveSanctionOrderModal';
import { PrintablePassSlipModal } from '@/components/leave/PrintablePassSlipModal';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth/AuthContext';
import { LeaveRequest } from '@/types';
import { UserRole } from '@/types/database';
import { ROLE_LABELS, getTransferTargetsForRole } from '@/lib/auth/roles';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  Users,
  Calendar,
  Clock,
  FileCheck,
  Loader2,
  RefreshCw,
  PlusSquare,
  FileText,
  MessageSquare,
  Printer,
  AlertCircle,
  ArrowUpRight,
} from 'lucide-react';

interface SubordinateMember {
  id: string;
  employee_id: string;
  name: string;
  email: string;
  designation: string;
  role: UserRole;
  department_name: string;
}

interface HierarchyReviewPortalProps {
  portalRole: 'principal' | 'vice_chancellor';
}

export const HierarchyReviewPortal: React.FC<HierarchyReviewPortalProps> = ({ portalRole }) => {
  const { user, profile, session, isLiveSupabase } = useAuth();
  const accessToken = session?.access_token;

  const isPrincipal = portalRole === 'principal';
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [subordinates, setSubordinates] = useState<SubordinateMember[]>([]);
  const [stats, setStats] = useState({
    totalSubordinates: 0,
    activeLeavesToday: 0,
    pendingApprovals: 0,
    approvedTotal: 0,
  });
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [commentsById, setCommentsById] = useState<Record<string, string>>({});
  const [recordFilter, setRecordFilter] = useState<'all' | 'pending' | 'forwarded' | 'reviewed'>('all');
  const transferTargets = getTransferTargetsForRole(portalRole);

  const [selectedSlipItem, setSelectedSlipItem] = useState<LeaveRequest | null>(null);
  const [isSanctionSlipOpen, setIsSanctionSlipOpen] = useState(false);
  const [isPassSlipOpen, setIsPassSlipOpen] = useState(false);

  const displayName = profile?.name || (isPrincipal ? 'College Principal' : 'University Vice Chancellor');
  const displayDesig = profile?.designation || ROLE_LABELS[portalRole];
  const displayEmpId = profile?.employee_id || (isPrincipal ? 'PRN-2026-001' : 'VC-2026-001');
  const displayEmail = user?.email || (isPrincipal ? 'principal@university.edu' : 'vc@university.edu');

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setActionFeedback({ type, text });
    setTimeout(() => setActionFeedback(null), 6000);
  };

  const loadData = useCallback(async () => {
    if (isLiveSupabase && !accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/leaves/review', {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setRequests(Array.isArray(data.requests) ? data.requests : []);
        setSubordinates(Array.isArray(data.subordinates) ? data.subordinates : []);
        if (data.stats) setStats(data.stats);
      } else {
        showFeedback('error', data.error || 'Could not load approval queue.');
      }
    } catch (err) {
      console.error('Error loading executive review queue:', err);
      showFeedback('error', 'Failed to load hierarchy review queue.');
    } finally {
      setLoading(false);
    }
  }, [isLiveSupabase, accessToken]);

  useEffect(() => {
    if (isLiveSupabase && !accessToken) return;
    let active = true;
    fetch('/api/leaves/review', {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      cache: 'no-store',
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok && data.success) {
          setRequests(Array.isArray(data.requests) ? data.requests : []);
          setSubordinates(Array.isArray(data.subordinates) ? data.subordinates : []);
          if (data.stats) setStats(data.stats);
        } else {
          setActionFeedback({ type: 'error', text: data.error || 'Could not load approval queue.' });
        }
      })
      .catch((err) => {
        console.error('Error loading executive review queue:', err);
        if (active) {
          setActionFeedback({ type: 'error', text: 'Failed to load hierarchy review queue.' });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isLiveSupabase, accessToken]);

  const handleDecision = async (
    leaveId: string,
    newStatus: 'Approved' | 'Rejected' | 'Clarification Requested'
  ) => {
    setProcessingId(leaveId);
    const dbAction: 'approved' | 'rejected' | 'clarification' =
      newStatus === 'Rejected' ? 'rejected' : newStatus === 'Clarification Requested' ? 'clarification' : 'approved';
    const remarks = (commentsById[leaveId] || '').trim();

    try {
      if (isLiveSupabase) {
        const res = await fetch('/api/leaves/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({ leaveId, action: dbAction, remarks }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showFeedback('error', data.error || 'Failed to record decision.');
          setProcessingId(null);
          return;
        }
      }

      setRequests((prev) =>
        prev.map((item) =>
          item.id === leaveId
            ? {
                ...item,
                status: newStatus,
                hodComment: remarks || item.hodComment,
                approvalsHistory: [
                  ...(item.approvalsHistory || []),
                  {
                    action: dbAction,
                    remarks: remarks || `Action recorded by ${ROLE_LABELS[portalRole]}: ${dbAction}`,
                    action_time: new Date().toISOString(),
                  },
                ],
              }
            : item
        )
      );
      setCommentsById((prev) => {
        const next = { ...prev };
        delete next[leaveId];
        return next;
      });
      showFeedback(
        'success',
        `Application ${leaveId.slice(0, 8).toUpperCase()} marked "${newStatus}" by ${ROLE_LABELS[portalRole]}.`
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleTransferHigher = async (leaveId: string) => {
    const targetRole = transferTargets[0];
    if (!targetRole) return;
    setProcessingId(leaveId);
    const remarks =
      (commentsById[leaveId] || '').trim() ||
      `Recommended & transferred higher by ${ROLE_LABELS[portalRole]} to ${ROLE_LABELS[targetRole]}.`;

    try {
      if (isLiveSupabase) {
        const res = await fetch('/api/leaves/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({ leaveId, action: 'transfer', targetRole, remarks }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showFeedback('error', data.error || 'Failed to transfer leave application higher.');
          setProcessingId(null);
          return;
        }
      }

      const nowIso = new Date().toISOString();
      setRequests((prev) =>
        prev.map((item) =>
          item.id === leaveId
            ? {
                ...item,
                status: 'Pending Vice Chancellor',
                forwardedToRole: targetRole,
                canAct: false,
                hodComment: remarks,
                approvalsHistory: [
                  ...(item.approvalsHistory || []),
                  {
                    action: `transferred_to_${targetRole}`,
                    remarks,
                    action_time: nowIso,
                  },
                ],
              }
            : item
        )
      );
      setCommentsById((prev) => {
        const next = { ...prev };
        delete next[leaveId];
        return next;
      });
      showFeedback(
        'success',
        `Application ${leaveId.slice(0, 8).toUpperCase()} transferred higher to ${ROLE_LABELS[targetRole]}. Lower tiers will be notified upon approval.`
      );
    } finally {
      setProcessingId(null);
    }
  };

  const filteredRequests = requests.filter((r) => {
    if (recordFilter === 'pending') {
      return (r.canAct ?? true) && (r.status.startsWith('Pending') || r.status === 'Clarification Requested');
    }
    if (recordFilter === 'forwarded') {
      return isPrincipal && r.status === 'Pending Vice Chancellor';
    }
    if (recordFilter === 'reviewed') {
      return r.status === 'Approved' || r.status === 'Rejected';
    }
    return true;
  });

  const targetApplicantLabel = isPrincipal ? 'Heads of Department (HODs)' : 'Principals';

  return (
    <ProtectedRoute allowedRoles={[portalRole]}>
      <div className="flex flex-col md:flex-row gap-6">
        <Sidebar
          role={portalRole}
          userName={displayName}
          department="Central Academic Governance"
          designation={displayDesig}
        />

        <div className="flex-1 min-w-0 space-y-6">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white p-6 rounded-2xl border-l-8 border-amber-500 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-400/30 inline-block mb-1.5 font-mono">
                {isPrincipal ? 'Principal Executive Authority' : 'Vice Chancellor Supreme Review'}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold uppercase font-serif tracking-wide text-white">
                {displayName}
              </h1>
              <p className="text-xs text-blue-200/90 mt-0.5 font-medium">
                {displayDesig} | Reviewing {targetApplicantLabel}
              </p>
            </div>

            <div className="flex flex-col sm:items-end gap-2 text-xs text-slate-300">
              <div className="space-y-0.5 sm:text-right font-medium">
                <p><span className="text-slate-400">ID:</span> <span className="font-mono text-white font-bold">{displayEmpId}</span></p>
                <p><span className="text-slate-400">Email:</span> <span className="text-slate-200">{displayEmail}</span></p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={loadData}
                  disabled={loading}
                  className="bg-white/10 hover:bg-white/20 text-white border-white/30 text-xs rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                {isPrincipal && (
                  <Link
                    href="/faculty/apply-leave"
                    className="inline-flex items-center justify-center bg-emerald-700 hover:bg-emerald-800 text-white font-bold uppercase tracking-wider text-xs px-3.5 py-1.5 rounded-lg shadow-sm"
                  >
                    <PlusSquare className="w-3.5 h-3.5 mr-1.5" /> Apply Leave (To VC)
                  </Link>
                )}
              </div>
            </div>
          </div>

          {actionFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 ${
                actionFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              {actionFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span className="font-medium">{actionFeedback.text}</span>
            </div>
          )}

          {/* KPI Stats Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5 uppercase tracking-wider">
                <Users className="w-4 h-4 text-blue-900" /> {isPrincipal ? 'Total HODs' : 'Principals'}
              </div>
              <div className="text-2xl font-bold text-slate-950 mt-1.5">
                {stats.totalSubordinates} <span className="text-xs font-semibold text-slate-600">Active</span>
              </div>
            </div>

            <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
              <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5 uppercase tracking-wider">
                <Clock className="w-4 h-4 text-amber-700" /> Pending Review
              </div>
              <div className="text-2xl font-bold text-amber-950 mt-1.5">
                {
                  requests.filter(
                    (r) => (r.canAct ?? true) && (r.status.startsWith('Pending') || r.status === 'Clarification Requested')
                  ).length
                }{' '}
                <span className="text-xs font-semibold text-slate-600">Requests</span>
              </div>
            </div>

            <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
              <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5 uppercase tracking-wider">
                <Calendar className="w-4 h-4 text-emerald-700" /> On Leave Today
              </div>
              <div className="text-2xl font-bold text-slate-950 mt-1.5">
                {stats.activeLeavesToday} <span className="text-xs font-semibold text-slate-600">Personnel</span>
              </div>
            </div>

            <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5 uppercase tracking-wider">
                <FileCheck className="w-4 h-4 text-blue-900" /> Approved Total
              </div>
              <div className="text-2xl font-bold text-slate-950 mt-1.5">
                {requests.filter((r) => r.status === 'Approved').length}{' '}
                <span className="text-xs font-semibold text-slate-600">Records</span>
              </div>
            </div>
          </div>

          {/* Review Queue */}
          <div id="approvals">
            <Card
              title={`${isPrincipal ? 'HOD & Escalated' : 'Principal & Escalated'} Leave Review Queue`}
              subtitle={`Applications routed to ${ROLE_LABELS[portalRole]} for review or upward escalation`}
              action={
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setRecordFilter('all')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                      recordFilter === 'all' ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    All ({requests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordFilter('pending')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                      recordFilter === 'pending' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Pending
                  </button>
                  {isPrincipal && (
                    <button
                      type="button"
                      onClick={() => setRecordFilter('forwarded')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                        recordFilter === 'forwarded' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Transferred
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRecordFilter('reviewed')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                      recordFilter === 'reviewed' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Reviewed
                  </button>
                </div>
              }
            >
              {loading ? (
                <div className="min-h-[240px] py-8 text-center text-xs text-slate-600 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                  <span>Loading hierarchy leave requests...</span>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 p-4 space-y-1">
                  <FileText className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">
                    No {isPrincipal ? 'HOD' : 'Principal'} leave applications pending in this view.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredRequests.map((item) => (
                    <div key={item.id} className="bg-slate-50/90 rounded-xl p-4.5 border border-slate-200 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 text-sm">{item.facultyName}</span>
                            <span className="text-xs text-slate-600 font-medium">({item.designation})</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5">
                            ID: <span className="font-mono font-bold text-slate-800">{item.employeeId}</span> | Unit: {item.department} | Applied: {item.appliedOn}
                          </p>
                        </div>
                        <div className="flex items-center flex-wrap gap-2">
                          {item.transferHistory && item.transferHistory.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-300">
                              <ArrowUpRight className="w-3 h-3" />
                              Escalated ({ROLE_LABELS[item.transferHistory[item.transferHistory.length - 1].fromRole]} → {ROLE_LABELS[item.transferHistory[item.transferHistory.length - 1].toRole]})
                            </span>
                          )}
                          <span className="text-xs font-mono font-bold bg-slate-200/80 px-2.5 py-0.5 rounded text-slate-800">
                            {item.id.slice(0, 8).toUpperCase()}
                          </span>
                          <Badge status={item.status} />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Leave Category:</span>
                          <span className="text-slate-900 font-semibold">{item.leaveType}</span>
                        </div>
                        <div>
                          <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Requested Dates:</span>
                          <span className="text-slate-900 font-semibold">
                            {item.startDate} to {item.endDate} ({item.totalDays} Days)
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Justification:</span>
                          <span className="text-slate-800 italic font-medium">&quot;{item.reason}&quot;</span>
                        </div>
                      </div>

                      {item.approvalsHistory && item.approvalsHistory.length > 0 && (
                        <div className="bg-white rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                            Review History
                          </span>
                          {item.approvalsHistory.map((appr, idx) => (
                            <div key={idx} className="p-2 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                              <span className="text-slate-800 font-medium flex items-center gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5 text-blue-800 shrink-0" />
                                <span>[{appr.action.toUpperCase()}] {appr.remarks}</span>
                              </span>
                              {appr.action_time && (
                                <span className="text-[10px] font-mono text-slate-600 shrink-0">
                                  {new Date(appr.action_time).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {item.status === 'Approved' && (
                        <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSlipItem(item);
                              setIsSanctionSlipOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-700" />
                            Official Sanction Slip
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSlipItem(item);
                              setIsPassSlipOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-300 rounded-lg cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-blue-700" />
                            Gate Movement Pass
                          </button>
                        </div>
                      )}

                      {isPrincipal && (item.canAct === false) && item.status === 'Pending Vice Chancellor' && (
                        <div className="pt-3 border-t border-slate-200 flex items-center gap-2 text-xs bg-indigo-50/80 px-3 py-2.5 rounded-lg border border-indigo-200 text-indigo-950 font-semibold">
                          <ArrowUpRight className="w-4 h-4 text-indigo-700 shrink-0" />
                          <span>Transferred higher to Vice Chancellor — awaiting final sanction. Lower tiers will be notified upon approval.</span>
                        </div>
                      )}

                      {(item.canAct ?? true) && (item.status.startsWith('Pending') || item.status === 'Clarification Requested') && (
                        <div className="pt-3 border-t border-slate-200 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <input
                              type="text"
                              aria-label={`Review remarks for ${item.facultyName}`}
                              placeholder={`Add ${ROLE_LABELS[portalRole]} review remarks or forwarding note...`}
                              value={commentsById[item.id] || ''}
                              onChange={(e) => setCommentsById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                              className="flex-1 py-2 px-3 text-xs border border-slate-300 focus:outline-none focus:border-blue-900 rounded-lg bg-white text-slate-900"
                            />
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={processingId === item.id}
                                onClick={() => handleDecision(item.id, 'Approved')}
                                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-lg"
                              >
                                {processingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1" />}
                                Approve
                              </Button>
                              {transferTargets.length > 0 && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={processingId === item.id}
                                  onClick={() => handleTransferHigher(item.id)}
                                  className="bg-indigo-700 hover:bg-indigo-800 text-white border-indigo-700 font-bold text-xs rounded-lg"
                                >
                                  {processingId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                                  )}
                                  Transfer to {ROLE_LABELS[transferTargets[0]]}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={processingId === item.id}
                                onClick={() => handleDecision(item.id, 'Clarification Requested')}
                                className="text-xs rounded-lg"
                              >
                                <HelpCircle className="w-3.5 h-3.5 mr-1" /> Clarify
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={processingId === item.id}
                                onClick={() => handleDecision(item.id, 'Rejected')}
                                className="text-xs rounded-lg"
                              >
                                <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Subordinate Directory */}
          <div id="roster">
            <Card
              title={`${targetApplicantLabel} Directory (${subordinates.length})`}
              subtitle={`Personnel directly under ${ROLE_LABELS[portalRole]} leave jurisdiction`}
            >
              {subordinates.length === 0 ? (
                <p className="text-xs text-slate-600 py-4">No accounts registered under this tier yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-800 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="py-3 px-3.5">Employee ID</th>
                        <th className="py-3 px-3.5">Name</th>
                        <th className="py-3 px-3.5">Designation</th>
                        <th className="py-3 px-3.5">Department / Unit</th>
                        <th className="py-3 px-3.5">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subordinates.map((s) => (
                        <tr key={s.id} className="hover:bg-blue-50/30">
                          <td className="py-3 px-3.5 font-mono font-bold text-blue-900 whitespace-nowrap">{s.employee_id}</td>
                          <td className="py-3 px-3.5 font-semibold text-slate-900">{s.name}</td>
                          <td className="py-3 px-3.5 text-slate-700">{s.designation}</td>
                          <td className="py-3 px-3.5 text-slate-700">{s.department_name}</td>
                          <td className="py-3 px-3.5 font-mono text-slate-600">{s.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          {/* Institutional Leave Reports */}
          <div id="reports">
            <LeaveReportManager />
          </div>
        </div>
      </div>

      {selectedSlipItem && (
        <>
          <LeaveSanctionOrderModal
            isOpen={isSanctionSlipOpen}
            onClose={() => {
              setIsSanctionSlipOpen(false);
              setSelectedSlipItem(null);
            }}
            leave={{
              id: selectedSlipItem.id,
              facultyName: selectedSlipItem.facultyName,
              employeeId: selectedSlipItem.employeeId,
              designation: selectedSlipItem.designation,
              department: selectedSlipItem.department,
              leaveType: selectedSlipItem.leaveType,
              startDate: selectedSlipItem.startDate,
              endDate: selectedSlipItem.endDate,
              totalDays: selectedSlipItem.totalDays,
              reason: selectedSlipItem.reason,
              status: selectedSlipItem.status,
              appliedOn: selectedSlipItem.appliedOn,
              hodComment: selectedSlipItem.hodComment,
              authorityTitle: `${ROLE_LABELS[portalRole]} (Competent Authority)`,
              contactDuringLeave: selectedSlipItem.contactDuringLeave,
              approvalsHistory: selectedSlipItem.approvalsHistory,
              hodSignatureUrl: profile?.signature_url || undefined,
            }}
          />

          <PrintablePassSlipModal
            isOpen={isPassSlipOpen}
            onClose={() => {
              setIsPassSlipOpen(false);
              setSelectedSlipItem(null);
            }}
            leave={{
              id: selectedSlipItem.id,
              facultyName: selectedSlipItem.facultyName,
              employeeId: selectedSlipItem.employeeId,
              designation: selectedSlipItem.designation,
              department: selectedSlipItem.department,
              leaveType: selectedSlipItem.leaveType,
              startDate: selectedSlipItem.startDate,
              endDate: selectedSlipItem.endDate,
              totalDays: selectedSlipItem.totalDays,
              reason: selectedSlipItem.reason,
              status: selectedSlipItem.status,
              appliedOn: selectedSlipItem.appliedOn,
              hodComment: selectedSlipItem.hodComment,
              contactDuringLeave: selectedSlipItem.contactDuringLeave,
              approvalsHistory: selectedSlipItem.approvalsHistory,
              hodSignatureUrl: profile?.signature_url || undefined,
            }}
          />
        </>
      )}
    </ProtectedRoute>
  );
};
