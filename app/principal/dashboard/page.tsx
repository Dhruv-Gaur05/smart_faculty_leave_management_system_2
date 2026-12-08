'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  Award,
  LogOut,
  CheckSquare,
  PlusSquare,
  Clock,
  Mail,
  BadgeCheck,
  CheckCircle2,
} from 'lucide-react';

export default function PrincipalDashboardPage() {
  const { user, profile, signOut } = useAuth();
  const router = useRouter();

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
  };

  return (
    <ProtectedRoute allowedRoles={['principal']}>
      <div className="space-y-6">
        <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white p-6 rounded-2xl border-l-8 border-amber-500 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-400/30 inline-block mb-1.5 font-mono">
              Authorized Principal Session
            </span>
            <h1 className="text-xl sm:text-2xl font-bold uppercase font-serif tracking-wide text-white">
              Principal Executive Portal
            </h1>
            <p className="text-xs text-blue-200/90 mt-0.5 font-medium">
              Welcome, {profile?.name || user?.email} (HOD Leave Approver &amp; Institutional Officer)
            </p>
          </div>
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSignOut}
              className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white rounded-lg px-3.5 py-2"
            >
              <LogOut className="w-3.5 h-3.5 mr-1.5" /> Sign Out
            </Button>
          </div>
        </div>

        <Card title="Principal Institutional Credentials" subtitle="Reviews HOD leaves • Own leaves route to Vice Chancellor">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Name</span>
              <span className="text-slate-900 font-bold text-sm mt-1 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-blue-900" />
                {profile?.name || 'Principal'}
              </span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Employee ID</span>
              <span className="text-slate-900 font-mono font-bold text-sm mt-1 flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4 text-blue-900" />
                {profile?.employee_id || 'PRN-ID'}
              </span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Review Jurisdiction</span>
              <span className="text-slate-900 font-bold mt-1 block text-sm">Heads of Department (HODs)</span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Escalation Authority</span>
              <span className="text-blue-900 font-bold uppercase mt-1 block text-sm">Vice Chancellor</span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between text-xs text-slate-700 gap-2 font-medium">
            <div className="flex items-center space-x-2">
              <Mail className="w-4 h-4 text-slate-500" />
              <span>Institutional Email: <strong className="text-slate-900">{user?.email}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5 text-emerald-800 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Executive Sanction Authority: Active</span>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card title="HOD Leave Approvals" subtitle="Incoming HOD Requests">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              Review, approve, reject, or seek clarification on leave requests submitted by Department HODs.
            </p>
            <Link
              href="/principal"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <CheckSquare className="w-4 h-4 mr-1.5" /> Open HOD Approvals Queue
            </Link>
          </Card>

          <Card title="Apply for Personal Leave" subtitle="Routes to Vice Chancellor">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              Submit your personal or official leave request. All Principal leave applications go to the Vice Chancellor.
            </p>
            <Link
              href="/faculty/apply-leave"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <PlusSquare className="w-4 h-4 mr-1.5" /> Apply Leave (To Vice Chancellor)
            </Link>
          </Card>

          <Card title="My Leave History" subtitle="Track Submitted Applications">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              View status updates, Vice Chancellor remarks, sanction orders, and gate passes for your own leaves.
            </p>
            <Link
              href="/faculty/applications"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <Clock className="w-4 h-4 mr-1.5" /> View My Applications
            </Link>
          </Card>
        </div>
      </div>
    </ProtectedRoute>
  );
}
