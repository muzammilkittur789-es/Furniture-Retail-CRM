import { cookies } from 'next/headers';
import { Tablet, LayoutDashboard, ArrowRight, Sparkles, ShieldCheck, Lock } from 'lucide-react';
import {
  SHOWROOM_COOKIE_NAME,
  dbFindShowroomByExactSlug,
  dbGetShowroomById,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { getActiveSessionShowroomId } from '@/lib/security/session';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';

export const dynamic = 'force-dynamic';

export default async function RootHomePage() {
  const cookieStore = await cookies();
  const cookieSlug = cookieStore.get(SHOWROOM_COOKIE_NAME)?.value?.trim().toLowerCase();

  let showroom = cookieSlug ? await dbFindShowroomByExactSlug(cookieSlug) : null;
  if (!showroom) {
    const activeShowroomId = await getActiveSessionShowroomId();
    if (activeShowroomId) {
      showroom = await dbGetShowroomById(activeShowroomId);
    }
  }

  // Never expose a private client showroom on bare `/` to un-cookied visitors after slug rotation
  if (!showroom) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/20 to-slate-50 text-slate-900 flex flex-col justify-between p-5 sm:p-12 font-sans">
        <header className="max-w-5xl w-full mx-auto flex items-center justify-between border-b border-slate-200/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center font-display font-extrabold text-base shadow-sm">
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

  const access = evaluateShowroomAccess(showroom);

  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/20 to-slate-50 text-slate-900 flex flex-col justify-between p-4 sm:p-12 relative overflow-hidden font-sans">
      {/* Background Soft Blobs */}
      <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-indigo-200/30 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-[500px] h-[500px] bg-emerald-200/30 rounded-full blur-[120px] pointer-events-none" />

      {/* Top Header */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between border-b border-slate-200/80 pb-4 sm:pb-6 gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {showroom.logo_url ? (
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl border border-slate-200/90 flex items-center justify-center overflow-hidden shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={showroom.logo_url} alt={showroom.name} className="w-full h-full object-cover" />
            </div>
          ) : (
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-display text-base sm:text-xl font-bold shadow-md shadow-indigo-600/20 shrink-0">
              {showroom.short_code}
            </div>
          )}
          <div className="min-w-0">
            <span className="font-display text-base sm:text-2xl font-bold tracking-tight text-slate-900 block leading-tight truncate">
              {showroom.name}
            </span>
            <span className="text-[10px] sm:text-xs text-indigo-600 font-semibold tracking-wide block truncate">
              Showroom Management OS
            </span>
          </div>
        </div>
      </header>

      {/* Central Selection Section */}
      <main className="relative z-10 max-w-4xl w-full mx-auto my-12 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-indigo-200 text-xs font-semibold text-indigo-700 mb-6 shadow-sm">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
          <span>Welcome to {showroom.name}</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-display font-extrabold tracking-tight text-slate-900 mb-4 leading-tight">
          Select Your Workspace <span className="inline-block animate-bounce">✨</span>
        </h1>
        <p className="text-base sm:text-lg text-slate-600 max-w-xl mx-auto mb-12 font-normal">
          A high-velocity mobile app for showroom salesmen and an executive CRM for business owners.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left max-w-3xl mx-auto">
          {/* Card 1: Sales Tablet */}
          <a
            href={`/api/workspace/select?slug=${encodeURIComponent(showroom.slug)}&fresh=1&redirect=/sales`}
            className="group relative bg-white hover:bg-white border-2 border-slate-200/80 hover:border-indigo-500 rounded-3xl p-8 sm:p-10 transition-all duration-300 shadow-card hover:shadow-card-hover flex flex-col justify-between hover:-translate-y-1"
          >
            <div>
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-xs">
                <Tablet className="w-7 h-7 stroke-[2]" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mb-2 group-hover:text-indigo-600 transition-colors">
                Sales Floor
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed font-normal">
                Browse showroom furniture, generate fast WhatsApp quotes with custom discounts, and manage customer follow-ups.
              </p>
            </div>

            <div className="mt-8 flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-600 group-hover:translate-x-1 transition-transform">
              <span>Open Sales Floor</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </a>

          {/* Card 2: Admin Dashboard */}
          <a
            href={`/api/workspace/select?slug=${encodeURIComponent(showroom.slug)}&fresh=1&redirect=/admin`}
            className="group relative bg-white hover:bg-white border-2 border-slate-200/80 hover:border-indigo-500 rounded-3xl p-8 sm:p-10 transition-all duration-300 shadow-card hover:shadow-card-hover flex flex-col justify-between hover:-translate-y-1"
          >
            <div>
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-xs">
                <LayoutDashboard className="w-7 h-7 stroke-[2]" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mb-2 group-hover:text-indigo-600 transition-colors">
                Admin Dashboard
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed font-normal">
                Track revenue, view customer quotes, assign follow-up salespeople, manage stock, and control staff PINs.
              </p>
            </div>

            <div className="mt-8 flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-600 group-hover:translate-x-1 transition-transform">
              <span>Open Admin Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </a>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 max-w-6xl w-full mx-auto border-t border-slate-200/80 pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
        <p>© {new Date().getFullYear()} {showroom.name} • Showroom Operating System</p>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <a href="/privacy" className="hover:text-slate-900 underline underline-offset-2">
            Privacy Policy
          </a>
          <span>•</span>
          <a href="/terms" className="hover:text-slate-900 underline underline-offset-2">
            Terms of Service
          </a>
          <span className="hidden sm:inline">•</span>
          <span className="text-slate-400 font-mono hidden sm:inline">Authorized Personnel Only</span>
        </div>
      </footer>
    </div>
  );
}
