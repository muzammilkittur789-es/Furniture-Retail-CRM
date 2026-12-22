import { ShieldCheck, Lock } from 'lucide-react';

export function PrivateAccessScreen() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/20 to-slate-50 text-slate-900 flex flex-col justify-between p-5 sm:p-12 font-sans">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between border-b border-slate-200/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white flex items-center justify-center font-display font-extrabold text-base shadow-sm">
            WM
          </div>
          <div>
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 block leading-tight">
              Furniture Showroom OS
            </span>
            <span className="text-[11px] font-semibold text-indigo-600 block">
              by WiseMan Tech
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Encrypted Multi-Tenant</span>
        </span>
      </header>

      <main className="max-w-lg w-full mx-auto my-12 bg-white border border-slate-200/90 rounded-3xl p-7 sm:p-10 shadow-card text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-slate-900">
            Private Showroom Access
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            Every furniture showroom operates inside its own encrypted workspace. Please open the
            unique private link (<code className="font-mono text-indigo-600">/s/your-code</code>)
            shared with your showroom owner to launch your Sales Floor and Admin Dashboard.
          </p>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto border-t border-slate-200/80 pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
        <p>© {new Date().getFullYear()} WiseMan Tech • Furniture Showroom OS</p>
        <div className="flex items-center gap-3 text-[11px]">
          <a href="/privacy" className="hover:text-slate-900 underline underline-offset-2">
            Privacy Policy
          </a>
          <span>•</span>
          <a href="/terms" className="hover:text-slate-900 underline underline-offset-2">
            Terms of Service
          </a>
        </div>
      </footer>
    </div>
  );
}
