import { Tablet, LayoutDashboard, ArrowRight, Sparkles, Clock } from 'lucide-react';
import { notFound } from 'next/navigation';
import { dbFindShowroomByExactSlug, evaluateShowroomAccess } from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { SubscriptionExpiryBanner } from '@/components/common/subscription-expiry-banner';
import { WorkspaceCookieSync } from '@/components/common/workspace-cookie-sync';

export const dynamic = 'force-dynamic';

export default async function ShowroomSlugEntryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const showroom = await dbFindShowroomByExactSlug(slug);
  if (!showroom) {
    notFound();
  }
  const access = evaluateShowroomAccess(showroom);

  if (!access.isAllowed) {
    return (
      <>
        <WorkspaceCookieSync slug={showroom.slug} />
        <SubscriptionLockScreen showroom={showroom} reason={access.reason} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/20 to-slate-50 text-slate-900 flex flex-col justify-between p-4 sm:p-12 relative overflow-hidden font-sans">
      <WorkspaceCookieSync slug={showroom.slug} />

      <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-indigo-200/30 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-[500px] h-[500px] bg-emerald-200/30 rounded-full blur-[120px] pointer-events-none" />

      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between border-b border-slate-200/80 pb-4 sm:pb-6 gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {showroom.logo_url ? (
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-1 flex items-center justify-center overflow-hidden shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={showroom.logo_url} alt={showroom.name} className="w-full h-full object-contain" />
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

        {showroom.subscription_status === 'trial' && access.daysRemaining !== undefined && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Trial: {access.daysRemaining}d left</span>
          </div>
        )}
      </header>

      <main className="relative z-10 max-w-4xl w-full mx-auto my-12 text-center">
        {access.isExpiringSoon && (
          <div className="mb-6 text-left">
            <SubscriptionExpiryBanner showroom={showroom} daysRemaining={access.daysRemaining} />
          </div>
        )}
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
          <span className="font-mono text-slate-400 hidden sm:inline">Workspace: {showroom.slug}</span>
        </div>
      </footer>
    </div>
  );
}
