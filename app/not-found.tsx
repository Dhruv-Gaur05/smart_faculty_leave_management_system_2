import Link from 'next/link';
import { Home, LogIn, FileQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center space-y-5">
      <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
        <FileQuestion className="w-7 h-7" />
      </div>
      <div className="space-y-1.5">
        <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-900 bg-amber-100 px-2.5 py-0.5 rounded-full">
          HTTP 404 • Page Not Found
        </span>
        <h1 className="text-xl font-bold text-slate-900 font-serif pt-2">
          Requested Portal Page Not Found
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          The page URL you requested does not exist on the Bikaner Technical University Leave Management Portal or may have been moved.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
        >
          <Home className="w-3.5 h-3.5" />
          Return to Portal Home
        </Link>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
        >
          <LogIn className="w-3.5 h-3.5" />
          Portal Login
        </Link>
      </div>
    </div>
  );
}
