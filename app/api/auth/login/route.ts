// =====================================================================
// app/api/auth/login/route.ts — Login Bakso Ibu lewat Supabase Auth (Fase 0B)
//
// Alur:
// 1. Browser mengirim ID Akun + PIN ke route ini (semua role, termasuk crew).
// 2. Server mengecek PIN lewat fungsi login_with_pin (PIN tidak pernah keluar dari database).
// 3. Server memastikan akun Supabase Auth untuk user tsb ada (dibuat otomatis saat login pertama).
// 4. Server login ke Supabase Auth dengan password turunan rahasia (staf tidak pernah tahu),
//    lalu mengembalikan token sesi. Browser menyimpannya dengan supabase.auth.setSession().
//
// Variabel lingkungan yang WAJIB diisi di Vercel (Settings → Environment Variables):
//   NEXT_PUBLIC_SUPABASE_URL        (sudah ada)
//   NEXT_PUBLIC_SUPABASE_ANON_KEY   (sudah ada)
//   SUPABASE_SERVICE_ROLE_KEY       (Supabase → Project Settings → API Keys → service_role)
//   AUTH_PASSWORD_SECRET            (teks acak panjang, min. 32 karakter, JANGAN diganti setelah dipakai)
// Jangan pernah memberi awalan NEXT_PUBLIC_ pada dua variabel terakhir.
// =====================================================================

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PASSWORD_SECRET = process.env.AUTH_PASSWORD_SECRET;

const EMAIL_DOMAIN = 'erp.baksoibu.app'; // alamat internal, tidak ada email yang dikirim
const MAX_FAILS = 5;
const WINDOW_MINUTES = 10;

const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

function derivedPassword(appUserId: string) {
  return createHmac('sha256', PASSWORD_SECRET as string)
    .update(`baksoibu:${appUserId}`)
    .digest('hex');
}

export async function POST(req: Request) {
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY || !PASSWORD_SECRET) {
    console.error('Login: environment variable belum lengkap');
    return fail(500, 'Konfigurasi server belum lengkap. Hubungi admin.');
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }

  const pin = String(body?.pin ?? '').trim();
  const username = String(body?.username ?? '').trim().toLowerCase();
  if (!pin) return fail(400, 'Silakan masukkan PIN.');
  if (!username) return fail(400, 'Silakan isi ID Akun.');

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, noPersist);

  // ---- 1. Batasi percobaan salah ----
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const { count: failCount } = await admin
    .from('login_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('username', username)
    .eq('success', false)
    .gte('created_at', since);

  if ((failCount ?? 0) >= MAX_FAILS) {
    return fail(429, `Terlalu banyak percobaan salah. Coba lagi ${WINDOW_MINUTES} menit lagi.`);
  }

  // ---- 2. Cek PIN ----
  const { data: rows, error: rpcError } = await admin.rpc('login_with_pin', {
    p_username: username,
    p_pin: pin,
  });
  if (rpcError) {
    console.error('Login: login_with_pin error', rpcError);
    return fail(500, 'Gagal terhubung ke server. Coba lagi.');
  }

  const appUser = Array.isArray(rows) ? rows[0] : rows;
  await admin.from('login_attempts').insert({ username, success: !!appUser });

  if (!appUser) {
    return fail(401, 'ID Akun atau PIN salah.');
  }

  // ---- 3. Pastikan akun Supabase Auth ada ----
  const email = `u-${appUser.id}@${EMAIL_DOMAIN}`;
  const password = derivedPassword(appUser.id);

  const { data: linkRow } = await admin
    .from('users')
    .select('auth_id, full_name, staff_profile_id')
    .eq('id', appUser.id)
    .single();

  if (!linkRow?.auth_id) {
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { app_user_id: appUser.id, username: appUser.username },
    });
    if (createError && !/already|registered|exists/i.test(createError.message)) {
      console.error('Login: gagal membuat akun auth', createError);
      return fail(500, 'Gagal menyiapkan akun. Hubungi admin.');
    }
  }

  // ---- 4. Buat sesi ----
  const pub = createClient(SUPABASE_URL, ANON_KEY, noPersist);
  const { data: signed, error: signError } = await pub.auth.signInWithPassword({
    email,
    password,
  });
  if (signError || !signed?.session || !signed.user) {
    console.error('Login: gagal membuat sesi', signError);
    return fail(500, 'Gagal membuat sesi login. Hubungi admin.');
  }

  if (linkRow?.auth_id !== signed.user.id) {
    await admin.from('users').update({ auth_id: signed.user.id }).eq('id', appUser.id);
  }

  // Jabatan dari Database Pegawai (KASIR / KITCHEN / RUNNER / LEADER / ...)
  let position: string | null = null;
  if (linkRow?.staff_profile_id) {
    const { data: staff } = await admin
      .from('staff_profiles')
      .select('role')
      .eq('id', linkRow.staff_profile_id)
      .maybeSingle();
    position = staff?.role ? String(staff.role).toUpperCase() : null;
  }

  return NextResponse.json({
    user: { ...appUser, full_name: linkRow?.full_name ?? null, position },
    session: {
      access_token: signed.session.access_token,
      refresh_token: signed.session.refresh_token,
    },
  });
}