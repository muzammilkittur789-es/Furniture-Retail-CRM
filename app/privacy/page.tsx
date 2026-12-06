import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ShieldCheck, ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy (DPDP Act 2023) | ShowroomOS',
  description: 'Privacy Notice and Data Protection terms for Showroom Management Operating System.',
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
              <p className="text-xs text-slate-500">Last Updated: December 2026</p>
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
            Each participating furniture showroom using this platform acts as the{' '}
            <strong>Data Fiduciary</strong> for customer quotations, walk-in inquiries, and staff
            records created inside its workspace. The platform operator acts as a technical{' '}
            <strong>Data Processor</strong> storing workspace records cleanly partitioned by showroom
            identifier.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            2. Personal Data Collected &amp; Purpose Limitation
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Showroom Customers:</strong> Customer name, 10-digit WhatsApp mobile number,
              selected furniture specifications, customization notes, and advance booking token —
              used strictly to prepare quotations, share official PDF estimates, and conduct
              showroom follow-ups requested by the customer.
            </li>
            <li>
              <strong>Showroom Staff:</strong> Staff display name, role, and 4-digit access PIN
              stored using one-way salted cryptographic hashing (<code className="font-mono text-xs">scrypt</code>).
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            3. Security Safeguards &amp; Data Masking
          </h2>
          <p>
            All traffic runs over HTTPS/TLS with strict HSTS, CSP, and XSS headers. Staff and Admin
            sessions use signed <code className="font-mono text-xs">HttpOnly</code> cookies, public
            quotation links mask customer phone numbers (`••••XXXX`) and forbid search-engine
            indexing (<code className="font-mono text-xs">noindex</code>), and staff PINs are hashed
            irreversibly at rest.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="font-display font-bold text-base text-slate-900">
            4. Your Rights: Correction &amp; Erasure (Right to be Forgotten)
          </h2>
          <p>
            Under India&apos;s Digital Personal Data Protection Act, 2023, customers may request
            correction or permanent erasure of their quotation and contact information at any time
            by contacting the showroom owner shown on their quote. Authorized Showroom Owners can
            permanently erase any customer record directly from the Owner Dashboard.
          </p>
        </section>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>ShowroomOS Privacy Compliance</span>
          <Link href="/terms" className="text-indigo-600 font-semibold hover:underline">
            Read Terms of Service →
          </Link>
        </div>
      </div>
    </div>
  );
}
