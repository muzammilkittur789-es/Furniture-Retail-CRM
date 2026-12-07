import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ShieldCheck, ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy (DPDP Act 2023) | ShowroomOS by WiseMan Tech',
  description:
    'Privacy Notice, Application-Layer AES-256-GCM Encryption Architecture, and DPDP Act 2023 Compliance for ShowroomOS.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-8 px-4 sm:px-8 font-sans">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-display font-extrabold text-slate-900">
                Privacy Policy &amp; DPDP Act 2023 Notice
              </h1>
              <p className="text-xs text-slate-500">ShowroomOS by WiseMan Tech • Last Updated: December 2026</p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 px-3 py-2 rounded-xl bg-indigo-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </Link>
        </div>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            1. Scope &amp; Role Division (India DPDP Act, 2023)
          </h2>
          <p>
            Each participating furniture showroom using <strong>ShowroomOS</strong> acts as the{' '}
            <strong>Data Fiduciary</strong> for customer quotations, walk-in sales, and staff records
            created inside its showroom workspace. <strong>WiseMan Tech</strong> (platform operator)
            acts strictly as a technical <strong>Data Processor</strong>, providing isolated
            multi-tenant infrastructure partitioned by showroom workspace.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            2. Personal Data Collected &amp; Strict Purpose Limitation
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Showroom Customers:</strong> Customer name, 10-digit WhatsApp mobile number,
              selected furniture items, bespoke order notes, and advance token deposit — collected and
              processed solely to prepare quotations, generate official quote PDFs, track showroom
              follow-ups, and deliver owner closing summaries.
            </li>
            <li>
              <strong>Showroom Staff:</strong> Staff display name, role, and 4-digit access PIN stored
              irreversibly using salted one-way cryptographic hashing (<code className="font-mono text-xs">scrypt</code>).
            </li>
            <li>
              <strong>Showroom Business Metadata:</strong> Showroom trade name, workspace URL code,
              owner contact number, and subscription status used exclusively for multi-tenant routing,
              plan management, and automated 10:00 PM owner closing reports.
            </li>
          </ul>
          <p className="pt-1">
            We <strong>never</strong> sell, rent, advertise against, or share customer lists with third
            parties or competing showrooms.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            3. Automatic Database-Blind AES-256-GCM Encryption &amp; Security Controls
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Per-Showroom Application-Layer Encryption:</strong> All sensitive customer fields
              (customer name, WhatsApp number, order notes, and manager notes) are automatically
              encrypted inside the application runtime using a unique per-showroom 256-bit{' '}
              <strong>AES-256-GCM</strong> key (<code className="font-mono text-xs">enc2:</code>)
              before being written to the database.
            </li>
            <li>
              <strong>Split-Secret Key Isolation:</strong> Encryption master secrets are stored inside
              isolated application runtime environment variables—never stored inside database tables or
              database backups—so raw database tables, SQL logs, and exports never display readable
              customer names or phone numbers.
            </li>
            <li>
              <strong>Zero Operator Browsing:</strong> Multi-tenant administration tools (`/super-admin`)
              access only showroom names, slugs, and subscription status—never individual showroom
              customer quotations or contact books.
            </li>
            <li>
              <strong>Transport, Session &amp; Access Hardening:</strong> All connections enforce HTTPS/TLS
              with HSTS, CSP, and XSS protection headers, brute-force PIN lockout, PostgreSQL
              Row-Level Security (RLS), signed <code className="font-mono text-xs">HttpOnly</code>{' '}
              session cookies, masked customer phone numbers (`••••XXXX`) on shared quote links, and
              search-engine blocking (<code className="font-mono text-xs">noindex</code>).
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            4. Sub-Processors &amp; WhatsApp Delivery Providers
          </h2>
          <p>
            To operate reliably across devices, ShowroomOS uses isolated cloud infrastructure providers
            (<strong>Vercel</strong> for encrypted server runtime and <strong>Supabase</strong> for
            database storage) and WhatsApp dispatch providers (<strong>Twilio</strong> or{' '}
            <strong>Meta WhatsApp Cloud API</strong>) strictly to transmit automated daily 10:00 PM
            closing reports to subscribed showroom owners.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            5. Your Rights: Correction, Access &amp; Permanent Erasure
          </h2>
          <p>
            Under India&apos;s Digital Personal Data Protection Act, 2023, customers may request
            correction or permanent erasure of their quotation and contact records at any time by
            contacting the furniture showroom shown on their quote. Authorized Showroom Owners can
            permanently erase any customer quote and linked follow-up record directly from the Owner
            Dashboard, and entire test or offboarded showroom workspaces can be permanently purged with
            cascading deletion across all database tables.
          </p>
        </section>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>ShowroomOS by WiseMan Tech • DPDP Compliance</span>
          <Link href="/terms" className="text-indigo-600 font-semibold hover:underline">
            Read Terms of Service →
          </Link>
        </div>
      </div>
    </div>
  );
}
