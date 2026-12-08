import React from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import {
  FileText,
  CheckSquare,
  ShieldCheck,
  ArrowRight,
  FileSpreadsheet,
  Printer,
  PenTool,
  Calendar,
  Award,
  Crown
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="space-y-8">
      {/* Official Announcement Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white p-6 sm:p-8 rounded-2xl border-l-8 border-amber-500 shadow-md">
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="w-16 h-16 rounded-xl bg-white border border-amber-400 p-1 flex items-center justify-center shrink-0 mt-0.5 shadow-md">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/btu-logo.png" alt="BTU Logo" className="w-full h-full object-contain" />
          </div>
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-blue-900/60 border border-blue-700/50 text-[11px] font-semibold text-blue-200 uppercase tracking-wider mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Bikaner Technical University (BTU) • Academic Administration Portal
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white uppercase font-serif">
              Faculty Leave Management &amp; Approval System
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-3xl leading-relaxed">
              Centralized platform for university teaching personnel, department heads (HODs), and executive administration. Submit leave requests, manage departmental teaching schedules, review academic justifications, and access institutional leave records.
            </p>
          </div>
        </div>
      </div>

      {/* Role Selection Portals Grid */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 pb-2 border-b border-slate-200 gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider font-serif">
              Select Institutional Portal
            </h2>
            <p className="text-xs text-slate-600">Access your designated academic workplace using verified credentials</p>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-medium text-blue-900 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
            Single Sign-On (SSO) Enabled
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5">
          {/* Faculty Card */}
          <Card className="hover:border-blue-500 transition-all duration-200 hover:shadow-lg flex flex-col justify-between h-full">
            <div className="space-y-4 flex flex-col justify-between h-full">
              <div>
                <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900 shadow-2xs mb-4">
                  <FileText className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold text-blue-900 uppercase tracking-widest block">
                  Tier 1 • Teaching Staff
                </span>
                <h3 className="text-base font-bold text-slate-900 font-serif mt-0.5">Faculty Portal</h3>
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                  Apply for CL, EL, ML, DL, or SCL leaves, attach proof, and track HOD approvals &amp; gate passes.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 mt-auto">
                <Link
                  href="/faculty/dashboard"
                  className="inline-flex items-center justify-center w-full text-xs py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-xs hover:shadow transition-all"
                >
                  <span>Enter Faculty</span> <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </div>
          </Card>

          {/* HOD Card */}
          <Card className="hover:border-amber-500 transition-all duration-200 hover:shadow-lg flex flex-col justify-between h-full">
            <div className="space-y-4 flex flex-col justify-between h-full">
              <div>
                <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 shadow-2xs mb-4">
                  <CheckSquare className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold text-amber-900 uppercase tracking-widest block">
                  Tier 2 • Department Head
                </span>
                <h3 className="text-base font-bold text-slate-900 font-serif mt-0.5">HOD Portal</h3>
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                  Review department faculty leave requests and submit personal HOD leaves to the Principal.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 mt-auto">
                <Link
                  href="/hod/dashboard"
                  className="inline-flex items-center justify-center w-full text-xs py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-xs hover:shadow transition-all"
                >
                  <span>Enter HOD</span> <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </div>
          </Card>

          {/* Principal Card */}
          <Card className="hover:border-emerald-500 transition-all duration-200 hover:shadow-lg flex flex-col justify-between h-full">
            <div className="space-y-4 flex flex-col justify-between h-full">
              <div>
                <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shadow-2xs mb-4">
                  <Award className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-widest block">
                  Tier 3 • Institution Head
                </span>
                <h3 className="text-base font-bold text-slate-900 font-serif mt-0.5">Principal Portal</h3>
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                  Sanction leave requests from HODs and apply for Principal leave routed to the Vice Chancellor.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 mt-auto">
                <Link
                  href="/principal/dashboard"
                  className="inline-flex items-center justify-center w-full text-xs py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-xs hover:shadow transition-all"
                >
                  <span>Enter Principal</span> <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </div>
          </Card>

          {/* Vice Chancellor Card */}
          <Card className="hover:border-purple-500 transition-all duration-200 hover:shadow-lg flex flex-col justify-between h-full">
            <div className="space-y-4 flex flex-col justify-between h-full">
              <div>
                <div className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-900 shadow-2xs mb-4">
                  <Crown className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold text-purple-900 uppercase tracking-widest block">
                  Tier 4 • University Chief
                </span>
                <h3 className="text-base font-bold text-slate-900 font-serif mt-0.5">Vice Chancellor</h3>
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                  Evaluate and sanction leave requests submitted by Principals and monitor university reports.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 mt-auto">
                <Link
                  href="/vice-chancellor/dashboard"
                  className="inline-flex items-center justify-center w-full text-xs py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-xs hover:shadow transition-all"
                >
                  <span>Enter VC Portal</span> <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </div>
          </Card>

          {/* Admin Card */}
          <Card className="hover:border-indigo-500 transition-all duration-200 hover:shadow-lg flex flex-col justify-between h-full">
            <div className="space-y-4 flex flex-col justify-between h-full">
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-900 shadow-2xs mb-4">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold text-indigo-900 uppercase tracking-widest block">
                  Supreme Governance
                </span>
                <h3 className="text-base font-bold text-slate-900 font-serif mt-0.5">Admin Control</h3>
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                  Above all tiers: manage departments, onboard Principal/VC/HOD/Faculty, and oversee all leaves.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 mt-auto">
                <Link
                  href="/admin/dashboard"
                  className="inline-flex items-center justify-center w-full text-xs py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-xs hover:shadow transition-all"
                >
                  <span>Enter Admin</span> <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Modern University Capabilities Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">Printable Pass Slips</div>
            <div className="text-[11px] text-slate-500">Campus security gate passes</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900 shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">Excel / CSV Reports</div>
            <div className="text-[11px] text-slate-500">Monthly &amp; annual exports</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
            <PenTool className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">Digital Signatures</div>
            <div className="text-[11px] text-slate-500">Official verified seals</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-900 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">Academic Calendar</div>
            <div className="text-[11px] text-slate-500">Public holidays auto-deduction</div>
          </div>
        </div>
      </div>

      {/* Official Leave Workflow Steps */}
      <Card title="Institutional Leave Processing Protocol" subtitle="Standardized 4-tier academic compliance & governance workflow">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50/90 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold text-blue-900">
              <span className="w-6 h-6 bg-blue-900 text-white rounded-full flex items-center justify-center text-[11px] font-mono">1</span>
              <span>Formal Application</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Faculty submits period, category (CL, EL, ML, DL), and academic justification via authenticated session.
            </p>
          </div>

          <div className="p-4 bg-slate-50/90 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold text-blue-900">
              <span className="w-6 h-6 bg-blue-900 text-white rounded-full flex items-center justify-center text-[11px] font-mono">2</span>
              <span>Department Review</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Head of Department verifies lecture substitution, examination duties, and department quorum.
            </p>
          </div>

          <div className="p-4 bg-slate-50/90 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold text-blue-900">
              <span className="w-6 h-6 bg-blue-900 text-white rounded-full flex items-center justify-center text-[11px] font-mono">3</span>
              <span>Sanction or Clarification</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              HOD sanctions approval, requests documented clarification, or issues reasoned return remarks.
            </p>
          </div>

          <div className="p-4 bg-slate-50/90 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold text-blue-900">
              <span className="w-6 h-6 bg-blue-900 text-white rounded-full flex items-center justify-center text-[11px] font-mono">4</span>
              <span>Registry Archival</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Faculty receives real-time status update; official record logged in database for academic session audits.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
