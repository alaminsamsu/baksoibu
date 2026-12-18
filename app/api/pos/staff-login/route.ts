// =====================================================================
// app/api/pos/staff-login/route.ts — Kasir / Leader masuk ke POS di tablet outlet
// Header: Authorization: Bearer <token tablet>
// Body  : { username, pin }  ->  { staff }
// Tablet tetap login sebagai tablet; kasir hanya "diverifikasi" dengan ID + PIN.
// =====================================================================

import { NextResponse } from 'next/server';
import { adminClient, fail, normRole } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FAILS = 5;
const WINDOW_MINUTES = 10;

export async function POST(req: Request) {
  const admin = adminClient();

  // 1. Pastikan yang memanggil adalah tablet outlet yang terdaftar
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return fail(401, 'Tablet belum terpasang. Buka /pos/setup.');

  const { data: authData } = await admin.auth.getUser(token);
  const meta: any = authData?.user?.app_metadata || {};
  if (!authData?.user || meta.kind !== 'pos_device') return fail(401, 'Tablet tidak dikenali. Pasang ulang tablet.');

  const { data: device } = await admin
    .from('pos_devices')
    .select('id, location_id, is_active')
    .eq('id', meta.device_id)
    .maybeSingle();
  if (!device || !device.is_active) return fail(403, 'Tablet ini sudah dinonaktifkan.');

  // 2. Cek ID + PIN
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }
  const username = String(body?.username ?? '').trim().toLowerCase();
  const pin = String(body?.pin ?? '').trim();
  if (!username || !pin) return fail(400, 'Isi ID Akun dan PIN.');

  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin
    .from('login_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('username', username)
    .eq('success', false)
    .gte('created_at', since);
  if ((count ?? 0) >= MAX_FAILS) {
    return fail(429, `Terlalu banyak percobaan salah. Coba lagi ${WINDOW_MINUTES} menit lagi.`);
  }

  const { data: rows, error } = await admin.rpc('login_with_pin', { p_username: username, p_pin: pin });
  if (error) {
    console.error('POS staff-login: login_with_pin error', error);
    return fail(500, 'Gagal terhubung ke server. Coba lagi.');
  }
  const user = Array.isArray(rows) ? rows[0] : rows;
  await admin.from('login_attempts').insert({ username, success: !!user });
  if (!user) return fail(401, 'ID Akun atau PIN salah.');
  if (user.must_change_pin) return fail(403, 'PIN masih PIN sementara. Ganti PIN dulu lewat ERP.');

  // 3. Hanya Kasir, Leader (dan Owner) yang boleh membuka POS
  const { data: info } = await admin
    .from('users')
    .select('full_name, staff_profile_id')
    .eq('id', user.id)
    .maybeSingle();

  let position: string | null = null;
  if (info?.staff_profile_id) {
    const { data: staff } = await admin
      .from('staff_profiles')
      .select('role')
      .eq('id', info.staff_profile_id)
      .maybeSingle();
    position = staff?.role ? String(staff.role).toUpperCase() : null;
  }

  const role = normRole(user.role);
  const isOwner = role === 'OWNER';
  const isLeader = role === 'LEADER';
  const isKasir = role === 'CREW' && position === 'KASIR';
  if (!isOwner && !isLeader && !isKasir) {
    return fail(403, 'Hanya Kasir dan Leader yang bisa masuk ke POS.');
  }
  if (!isOwner && user.location_id !== device.location_id) {
    return fail(403, 'Akun ini terdaftar di outlet lain.');
  }

  return NextResponse.json({
    staff: {
      id: user.id,
      username: user.username,
      full_name: info?.full_name || user.username,
      role: isOwner ? 'OWNER' : isLeader ? 'LEADER' : 'KASIR',
    },
  });
}