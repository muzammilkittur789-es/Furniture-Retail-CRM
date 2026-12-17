/**
 * One-time Security Backfill Script:
 * 1. Hashes any remaining plaintext `staff.pin` rows with salted `scrypt:`.
 * 2. Encrypts any pre-vault plaintext `quotes` and `followups` PII fields with `enc2:`
 *    ONLY when AUTH_SESSION_SECRET (16+ chars) is explicitly loaded in env.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/migrate-security-backfill.ts
 */

import { createClient } from '@supabase/supabase-js';
import { hashPin, isHashedPin } from '../lib/security/pin';
import { encryptShowroomPii, isServerEncrypted } from '../lib/security/server-vault';

async function main() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const authSecret = (process.env.AUTH_SESSION_SECRET || '').trim();

  if (!url || !serviceKey) {
    console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Backfill plaintext staff PINs -> scrypt:
  const { data: staffRows, error: staffErr } = await supabase
    .from('staff')
    .select('id, showroom_id, pin');

  if (staffErr) {
    console.error('❌ Failed to fetch staff rows:', staffErr.message);
    process.exit(1);
  }

  let hashedCount = 0;
  for (const row of staffRows || []) {
    if (row.pin && !isHashedPin(row.pin)) {
      const { error: updErr } = await supabase
        .from('staff')
        .update({ pin: hashPin(String(row.pin)), updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (updErr) {
        console.error(`❌ Failed to hash PIN for staff ${row.id}:`, updErr.message);
      } else {
        hashedCount++;
      }
    }
  }
  console.log(`✅ Staff PIN audit: ${hashedCount} legacy plaintext PIN(s) upgraded to scrypt.`);

  // 2. Backfill plaintext quotes/followups -> enc2: (strictly gated on real AUTH_SESSION_SECRET)
  if (authSecret.length < 16) {
    console.log(
      'ℹ️ AUTH_SESSION_SECRET (16+ chars) not loaded in env — skipping enc2 PII backfill to avoid encrypting with a dev fallback key.'
    );
    return;
  }

  const { data: quoteRows, error: qErr } = await supabase
    .from('quotes')
    .select('id, showroom_id, customer_name, customer_whatsapp, order_notes');
  if (qErr) {
    console.error('❌ Failed to fetch quotes:', qErr.message);
    process.exit(1);
  }

  let encQuotesCount = 0;
  for (const q of quoteRows || []) {
    const sid = q.showroom_id || 'alishan-showroom-001';
    const needName = q.customer_name && !isServerEncrypted(q.customer_name) && !String(q.customer_name).startsWith('zk1:');
    const needPhone = q.customer_whatsapp && !isServerEncrypted(q.customer_whatsapp) && !String(q.customer_whatsapp).startsWith('zk1:');
    const needNotes = q.order_notes && !isServerEncrypted(q.order_notes) && !String(q.order_notes).startsWith('zk1:');
    if (needName || needPhone || needNotes) {
      const { error: updErr } = await supabase
        .from('quotes')
        .update({
          ...(needName ? { customer_name: encryptShowroomPii(q.customer_name, sid) } : {}),
          ...(needPhone ? { customer_whatsapp: encryptShowroomPii(q.customer_whatsapp, sid) } : {}),
          ...(needNotes ? { order_notes: encryptShowroomPii(q.order_notes, sid) } : {}),
        })
        .eq('id', q.id);
      if (!updErr) encQuotesCount++;
    }
  }

  const { data: fuRows, error: fuErr } = await supabase
    .from('followups')
    .select('id, showroom_id, customer_name, customer_whatsapp, order_notes, manager_note');
  if (fuErr) {
    console.error('❌ Failed to fetch followups:', fuErr.message);
    process.exit(1);
  }

  let encFuCount = 0;
  for (const f of fuRows || []) {
    const sid = f.showroom_id || 'alishan-showroom-001';
    const needName = f.customer_name && !isServerEncrypted(f.customer_name) && !String(f.customer_name).startsWith('zk1:');
    const needPhone = f.customer_whatsapp && !isServerEncrypted(f.customer_whatsapp) && !String(f.customer_whatsapp).startsWith('zk1:');
    const needNotes = f.order_notes && !isServerEncrypted(f.order_notes) && !String(f.order_notes).startsWith('zk1:');
    const needMgr = f.manager_note && !isServerEncrypted(f.manager_note) && !String(f.manager_note).startsWith('zk1:');
    if (needName || needPhone || needNotes || needMgr) {
      const { error: updErr } = await supabase
        .from('followups')
        .update({
          ...(needName ? { customer_name: encryptShowroomPii(f.customer_name, sid) } : {}),
          ...(needPhone ? { customer_whatsapp: encryptShowroomPii(f.customer_whatsapp, sid) } : {}),
          ...(needNotes ? { order_notes: encryptShowroomPii(f.order_notes, sid) } : {}),
          ...(needMgr ? { manager_note: encryptShowroomPii(f.manager_note, sid) } : {}),
        })
        .eq('id', f.id);
      if (!updErr) encFuCount++;
    }
  }

  console.log(`✅ PII Backfill complete: encrypted ${encQuotesCount} quote(s) and ${encFuCount} follow-up(s) with enc2:.`);
}

main().catch((err) => {
  console.error('❌ Security backfill failed:', err);
  process.exit(1);
});
