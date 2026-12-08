'use client';

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';

interface PolicyInfo {
  title: string;
  body: string[];
}

const FOOTER_TOPICS: Array<{ id: string; label: string; info: PolicyInfo }> = [
  {
    id: 'statutes',
    label: 'Institutional Statutes',
    info: {
      title: 'BTU Institutional Leave Statutes',
      body: [
        'All faculty leave applications and approvals are governed under Bikaner Technical University Academic Governance Ordinances.',
        'Sanctioning authority rests with the Head of Department (HOD) and University Administration.',
      ],
    },
  },
  {
    id: 'rules',
    label: 'Faculty Leave Rules',
    info: {
      title: 'Annual Leave Entitlements & Rules',
      body: [
        'Annual Quotas: Casual Leave (CL: 12 days), Earned Leave (EL: 15 days), Medical Leave (ML: 10 days), Duty Leave (DL: 10 days), Special Casual Leave (SCL: 10 days).',
        'Sundays and declared university holidays are excluded from CL, DL, and SCL deductions. Medical Leave and Duty Leave require supporting documentation.',
      ],
    },
  },
  {
    id: 'helpdesk',
    label: 'IT Helpdesk',
    info: {
      title: 'BTU Academic IT Support',
      body: [
        'For authentication recovery, role assignment, or calendar PDF inquiries, use the Forgot Password portal or contact your System Administrator.',
        'Support Office: Central Computing & ICT Center, Bikaner Technical University, Karni Industrial Area, Bikaner-334004.',
      ],
    },
  },
  {
    id: 'registrar',
    label: 'Registrar Secretariat',
    info: {
      title: 'Office of the Registrar Secretariat',
      body: [
        'Bikaner Technical University (State University Established by Govt. of Rajasthan)',
        'Campus Address: Karni Industrial Area, Pugal Road, Bikaner, Rajasthan 334004.',
      ],
    },
  },
];

export const Footer: React.FC = () => {
  const [activeTopic, setActiveTopic] = useState<PolicyInfo | null>(null);

  useEffect(() => {
    if (!activeTopic) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTopic(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeTopic]);

  return (
    <>
      <footer className="bg-slate-950 text-slate-300 text-xs py-8 border-t-2 border-amber-500/70 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-lg bg-white p-1 border border-amber-400/60 shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/btu-logo.png" alt="BTU Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="font-bold text-white uppercase tracking-wider font-serif">
                Bikaner Technical University (BTU)
              </p>
              <p className="text-slate-300 text-xs mt-0.5 leading-relaxed">
                Faculty Leave Management &amp; Approval System &copy; 2026. Official Academic Portal.
              </p>
            </div>
          </div>

          <nav aria-label="Footer institutional links" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-slate-300 text-xs">
            {FOOTER_TOPICS.map((item, idx) => (
              <React.Fragment key={item.id}>
                {idx > 0 && <span className="text-slate-600 hidden sm:inline">•</span>}
                <button
                  type="button"
                  onClick={() => setActiveTopic(item.info)}
                  className="hover:text-amber-300 underline-offset-4 hover:underline transition-colors cursor-pointer px-1 py-0.5"
                >
                  {item.label}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>
      </footer>

      {activeTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeTopic.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveTopic(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <div className="bg-white text-slate-900 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <h2 className="text-sm font-bold font-serif uppercase tracking-wider">{activeTopic.title}</h2>
              <button
                type="button"
                onClick={() => setActiveTopic(null)}
                aria-label="Close information dialog"
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              {activeTopic.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTopic(null)}
                  className="px-4 py-1.5 bg-blue-900 hover:bg-blue-950 text-white font-semibold rounded-lg text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
