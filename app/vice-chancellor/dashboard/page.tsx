'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  Crown,
  LogOut,
  CheckSquare,
  Users,
  FileSpreadsheet,
  Mail,
  BadgeCheck,
  CheckCircle2,
} from 'lucide-react';

export default function ViceChancellorDashboardPage() {
  const { user, profile, signOut } = useAuth();
  const router = useRouter();

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
  };

  return (
    <ProtectedRoute allowedRoles={['vice_chancellor']}>
      <div className="space-y-6">
        <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white p-6 rounded-2xl border-l-8 border-amber-500 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-400/30 inline-block mb-1.5 font-mono">
              Vice Chancellor Executive Portal
            </span>
            <h1 className="text-xl sm:text-2xl font-bold uppercase font-serif tracking-wide text-white">
              Office of the Vice Chancellor
            </h1>
            <p className="text-xs text-blue-200/90 mt-0.5 font-medium">
              Welcome, {profile?.name || user?.email} (Principal Leave Sanctioning Authority)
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

        <Card title="Vice Chancellor Institutional Credentials" subtitle="Top academic authority reviewing Principal leave requests">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Name</span>
              <span className="text-slate-900 font-bold text-sm mt-1 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-blue-900" />
                {profile?.name || 'Vice Chancellor'}
              </span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Employee ID</span>
              <span className="text-slate-900 font-mono font-bold text-sm mt-1 flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4 text-blue-900" />
                {profile?.employee_id || 'VC-ID'}
              </span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">Review Jurisdiction</span>
              <span className="text-slate-900 font-bold mt-1 block text-sm">Principals</span>
            </div>

            <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200">
              <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">System Governance</span>
              <span className="text-blue-900 font-bold uppercase mt-1 block text-sm">Supervised by Admin</span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between text-xs text-slate-700 gap-2 font-medium">
            <div className="flex items-center space-x-2">
              <Mail className="w-4 h-4 text-slate-500" />
              <span>Institutional Email: <strong className="text-slate-900">{user?.email}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5 text-emerald-800 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Supreme Academic Sanction Authority: Active</span>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card title="Principal Leave Queue" subtitle="Incoming Principal Applications">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              Review, sanction, clarify, or return leave applications submitted by Principals across the university.
            </p>
            <Link
              href="/vice-chancellor"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <CheckSquare className="w-4 h-4 mr-1.5" /> Open Principal Approvals
            </Link>
          </Card>

          <Card title="Principal Roster" subtitle="Executive Leadership Directory">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              View all appointed Principals reporting to the Office of the Vice Chancellor.
            </p>
            <Link
              href="/vice-chancellor#roster"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <Users className="w-4 h-4 mr-1.5" /> View Principal Roster
            </Link>
          </Card>

          <Card title="Institutional Reports" subtitle="Audited Leave Statements">
            <p className="text-xs text-slate-700 leading-relaxed mb-4 font-medium">
              Inspect university-wide leave statistics and export audited Excel/CSV statements.
            </p>
            <Link
              href="/vice-chancellor#reports"
              className="w-full inline-flex items-center justify-center py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Open Audited Reports
            </Link>
          </Card>
        </div>
      </div>
    </ProtectedRoute>
  );
}
