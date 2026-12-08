'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/lib/auth/AuthContext';
import { LeaveRequest } from '@/types';
import { UserRole } from '@/types/database';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { CheckCircle2, XCircle, HelpCircle, Loader2, RefreshCw, AlertCircle } from 'lucide-react';

type SupervisedRequest = LeaveRequest & { applicantRole?: UserRole };

export const AdminLeaveSupervisionCard: React.FC = () => {
  const { session, isLiveSupabase } = useAuth();
  const accessToken = session?.access_token;
  const [requests, setRequests] = useState<SupervisedRequest[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | 'faculty' | 'hod' | 'principal'>('all');
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [remarksById, setRemarksById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadQueue = useCallback(async () => {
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
      }
    } catch (err) {
      console.warn('Error loading all-tier leave supervision:', err);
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
        if (active && ok && data.success) {
          setRequests(Array.isArray(data.requests) ? data.requests : []);
        }
      })
      .catch((err) => {
        console.warn('Error loading all-tier leave supervision:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isLiveSupabase, accessToken]);

  const handleDecision = async (leaveId: string, action: 'approved' | 'rejected' | 'clarification') => {
    setProcessingId(leaveId);
    setFeedback(null);
    const remarks = (remarksById[leaveId] || '').trim();
    try {
      const res = await fetch('/api/leaves/review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ leaveId, action, remarks }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: 'error', text: data.error || 'Failed to record Admin override.' });
        return;
      }
      setFeedback({ type: 'success', text: data.message || `Leave marked ${action} by Admin.` });
      await loadQueue();
    } finally {
      setProcessingId(null);
    }
  };

  const pendingOrAll = requests.filter((r) => {
    if (roleFilter !== 'all' && r.applicantRole !== roleFilter) return false;
    return true;
  });

  return (
    <Card
      title="University-Wide Leave Hierarchy Supervision"
      subtitle="Admin sits above Faculty → HOD → Principal → Vice Chancellor and can supervise or sanction any tier"
      action={
        <Button size="sm" variant="outline" onClick={loadQueue} disabled={loading} className="text-xs rounded-lg">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All Tiers (${requests.length})` },
              { id: 'principal', label: `Principal Requests (${requests.filter((r) => r.applicantRole === 'principal').length})` },
              { id: 'hod', label: `HOD Requests (${requests.filter((r) => r.applicantRole === 'hod').length})` },
              { id: 'faculty', label: `Faculty Requests (${requests.filter((r) => r.applicantRole === 'faculty').length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                roleFilter === tab.id
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-600 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
            <span>Loading cross-hierarchy leave applications...</span>
          </div>
        ) : pendingOrAll.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-600 bg-slate-50 rounded-xl border border-dashed border-slate-300">
            No leave applications in the selected tier.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingOrAll.slice(0, 12).map((item) => (
              <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{item.facultyName}</span>
                    {item.applicantRole && (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-blue-100 text-blue-900 font-mono">
                        {ROLE_LABELS[item.applicantRole]}
                      </span>
                    )}
                    <span className="text-slate-600">• {item.department}</span>
                  </div>
                  <Badge status={item.status} />
                </div>
                <div className="text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                  <span><strong>Type:</strong> {item.leaveType}</span>
                  <span><strong>Dates:</strong> {item.startDate} to {item.endDate} ({item.totalDays}d)</span>
                  <span className="italic">&ldquo;{item.reason}&rdquo;</span>
                </div>
                {(item.status.startsWith('Pending') || item.status === 'Clarification Requested') && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200">
                    <input
                      type="text"
                      aria-label={`Admin remarks for ${item.facultyName}`}
                      placeholder="Optional Admin override remarks..."
                      value={remarksById[item.id] || ''}
                      onChange={(e) => setRemarksById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      className="flex-1 py-1.5 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item.id, 'approved')}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item.id, 'clarification')}
                        className="text-xs"
                      >
                        <HelpCircle className="w-3.5 h-3.5 mr-1" /> Clarify
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item.id, 'rejected')}
                        className="text-xs"
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
};
