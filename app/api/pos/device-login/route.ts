// =====================================================================
// app/api/pos/device-login/route.ts — Tablet outlet masuk "mode outlet"
// Body: { device_code, secret }  ->  { device, session }
// Tablet punya akun Supabase Auth sendiri (bukan akun pegawai).
// =====================================================================

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'crypto';
import { adminClient, fail } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string;
const PASSWORD_SECRET = process.env.AUTH_PASSWORD_SECRET as string;
const MAX_FAILS = 5;
const WINDOW_MINUTES = 10;

function devicePassword(deviceId: string) {
  return createHmac('sha256', PASSWORD_SECRET).update(`baksoibu-device:${deviceId}`).digest('hex');
}

export async function POST(req: Request) {
  if (!PASSWORD_SECRET || !ANON_KEY) return fail(500, 'Konfigurasi server belum lengkap.');

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }
  const code = String(body?.device_code ?? '').trim().toUpperCase();
  const secret = String(body?.secret ?? '').trim().toUpperCase();
  if (!code || !secret) return fail(400, 'Isi Kode Perangkat dan Kode Rahasia.');

  const admin = adminClient();
  const attemptKey = `device:${code}`;

  // Batasi percobaan salah
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin
    .from('login_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('username', attemptKey)
    .eq('success', false)
    .gte('created_at', since);
  if ((count ?? 0) >= MAX_FAILS) {
    return fail(429, `Terlalu banyak percobaan salah. Coba lagi ${WINDOW_MINUTES} menit lagi.`);
  }

  const { data: rows, error } = await admin.rpc('pos_device_check', { p_code: code, p_secret: secret });
  if (error) {
    console.error('POS device-login: pos_device_check error', error);
    return fail(500, 'Gagal terhubung ke server. Coba lagi.');
  }
  const device = Array.isArray(rows) ? rows[0] : rows;
  await admin.from('login_attempts').insert({ username: attemptKey, success: !!device });
  if (!device) return fail(401, 'Kode Perangkat atau Kode Rahasia salah.');

  // Akun login khusus tablet
  const email = `device-${device.id}@erp.baksoibu.app`;
  const password = devicePassword(device.id);

  if (!device.auth_user_id) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { kind: 'pos_device', device_id: device.id, location_id: device.location_id },
    });
    if (createError && !/already|registered|exists/i.test(createError.message)) {
      console.error('POS device-login: gagal membuat akun tablet', createError);
      return fail(500, 'Gagal menyiapkan tablet. Hubungi admin.');
    }
    if (created?.user) {
      await admin.from('pos_devices').update({ auth_user_id: created.user.id }).eq('id', device.id);
    }
  }

  const pub = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signed, error: signError } = await pub.auth.signInWithPassword({ email, password });
  if (signError || !signed?.session) {
    console.error('POS device-login: gagal membuat sesi', signError);
    return fail(500, 'Gagal membuat sesi tablet. Hubungi admin.');
  }

  const { data: loc } = await admin.from('locations').select('name').eq('id', device.location_id).maybeSingle();
  await admin.from('pos_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', device.id);

  return NextResponse.json({
    device: {
      id: device.id,
      code,
      name: device.name,
      location_id: device.location_id,
      location_name: loc?.name ?? 'Outlet',
    },
    session: {
      access_token: signed.session.access_token,
      refresh_token: signed.session.refresh_token,
    },
  });
}