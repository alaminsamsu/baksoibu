// =====================================================================
// app/api/auth/change-pin/route.ts — staf mengganti PIN sendiri (Fase 0B)
// Body: { old_pin, new_pin }   Header: Authorization: Bearer <access_token>
// =====================================================================

import { NextResponse } from 'next/server';
import { adminClient, fail, getCaller, isWeakPin } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return fail(401, 'Sesi tidak valid. Silakan login ulang.');

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }

  const oldPin = String(body?.old_pin ?? '').trim();
  const newPin = String(body?.new_pin ?? '').trim();

  if (!/^\d{6}$/.test(newPin)) return fail(400, 'PIN baru harus 6 angka.');
  if (isWeakPin(newPin)) return fail(400, 'PIN terlalu mudah ditebak (misal 123456 atau 111111).');
  if (newPin === oldPin) return fail(400, 'PIN baru harus berbeda dari PIN lama.');

  const { data: rows, error: checkError } = await admin.rpc('login_with_pin', {
    p_username: caller.username,
    p_pin: oldPin,
  });
  if (checkError) {
    console.error('change-pin check', checkError);
    return fail(500, 'Gagal terhubung ke server.');
  }
  const ok = Array.isArray(rows) ? rows.length > 0 : !!rows;
  if (!ok) return fail(401, 'PIN lama salah.');

  const { error } = await admin.rpc('set_user_pin', {
    p_user_id: caller.id,
    p_pin: newPin,
    p_must_change: false,
  });
  if (error) {
    console.error('change-pin set', error);
    return fail(500, 'Gagal menyimpan PIN baru.');
  }

  return NextResponse.json({ ok: true });
}