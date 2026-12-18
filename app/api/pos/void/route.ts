// =====================================================================
// app/api/pos/void/route.ts — Void item / batalkan bill, wajib persetujuan Leader
// Header: Authorization: Bearer <token tablet>
// Body  : { leader_username, leader_pin, order_id, order_item_id?, qty?, reason, requested_by }
//   - order_item_id diisi  -> void sebagian/seluruh qty item tsb
//   - order_item_id kosong -> batalkan seluruh bill
// Semua perubahan dilakukan di server & dicatat di pos_void_logs.
// =====================================================================

import { NextResponse } from 'next/server';
import { adminClient, fail, normRole } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FAILS = 5;
const WINDOW_MINUTES = 10;

export async function POST(req: Request) {
  const admin = adminClient();

  // 1. Tablet terdaftar
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return fail(401, 'Tablet belum terpasang.');
  const { data: authData } = await admin.auth.getUser(token);
  const meta: any = authData?.user?.app_metadata || {};
  if (!authData?.user || meta.kind !== 'pos_device') return fail(401, 'Tablet tidak dikenali.');
  const { data: device } = await admin
    .from('pos_devices')
    .select('id, location_id, is_active')
    .eq('id', meta.device_id)
    .maybeSingle();
  if (!device || !device.is_active) return fail(403, 'Tablet ini sudah dinonaktifkan.');

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }
  const username = String(body?.leader_username ?? '').trim().toLowerCase();
  const pin = String(body?.leader_pin ?? '').trim();
  const orderId = String(body?.order_id ?? '');
  const itemId = body?.order_item_id ? String(body.order_item_id) : null;
  const reason = String(body?.reason ?? '').trim();
  const requestedBy = body?.requested_by ? String(body.requested_by) : null;
  if (!username || !pin) return fail(400, 'Leader harus mengisi ID dan PIN.');
  if (!orderId) return fail(400, 'Bill tidak dipilih.');
  if (!reason) return fail(400, 'Pilih alasan void.');

  // 2. Cek ID + PIN Leader
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin
    .from('login_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('username', username)
    .eq('success', false)
    .gte('created_at', since);
  if ((count ?? 0) >= MAX_FAILS) return fail(429, `Terlalu banyak percobaan salah. Coba lagi ${WINDOW_MINUTES} menit lagi.`);

  const { data: rows, error: rpcErr } = await admin.rpc('login_with_pin', { p_username: username, p_pin: pin });
  if (rpcErr) {
    console.error('POS void: login_with_pin error', rpcErr);
    return fail(500, 'Gagal terhubung ke server. Coba lagi.');
  }
  const leader = Array.isArray(rows) ? rows[0] : rows;
  await admin.from('login_attempts').insert({ username, success: !!leader });
  if (!leader) return fail(401, 'ID atau PIN Leader salah.');
  const role = normRole(leader.role);
  if (role !== 'LEADER' && role !== 'OWNER') return fail(403, 'Persetujuan void hanya dari Leader.');
  if (role === 'LEADER' && leader.location_id !== device.location_id) return fail(403, 'Leader ini dari outlet lain.');

  // 3. Bill harus milik outlet ini & masih terbuka
  const { data: order } = await admin
    .from('pos_orders')
    .select('id, location_id, status')
    .eq('id', orderId)
    .maybeSingle();
  if (!order || order.location_id !== device.location_id) return fail(404, 'Bill tidak ditemukan.');
  if (order.status !== 'OPEN') return fail(400, 'Bill sudah dibayar atau dibatalkan.');

  const now = new Date().toISOString();

  if (itemId) {
    // ---- Void item ----
    const { data: item } = await admin
      .from('pos_order_items')
      .select('id, order_id, qty, unit_price, status')
      .eq('id', itemId)
      .maybeSingle();
    if (!item || item.order_id !== orderId || item.status !== 'ACTIVE') return fail(404, 'Item tidak ditemukan.');
    const qty = Math.min(Number(body?.qty ?? item.qty), Number(item.qty));
    if (!(qty > 0)) return fail(400, 'Jumlah void tidak valid.');

    const remaining = Number(item.qty) - qty;
    const { error: upErr } = remaining > 0
      ? await admin.from('pos_order_items').update({ qty: remaining, line_total: remaining * Number(item.unit_price) }).eq('id', item.id)
      : await admin.from('pos_order_items').update({ status: 'VOID' }).eq('id', item.id);
    if (upErr) {
      console.error('POS void: update item', upErr);
      return fail(500, 'Gagal void item.');
    }
    await admin.from('pos_void_logs').insert({
      order_id: orderId,
      order_item_id: item.id,
      action: 'VOID_ITEM',
      qty,
      amount: qty * Number(item.unit_price),
      reason,
      requested_by: requestedBy,
      approved_by: leader.id,
      created_at: now,
    });
  } else {
    // ---- Batalkan seluruh bill ----
    const { data: items } = await admin
      .from('pos_order_items')
      .select('qty, line_total')
      .eq('order_id', orderId)
      .eq('status', 'ACTIVE');
    const amount = (items ?? []).reduce((s: number, i: any) => s + Number(i.line_total), 0);
    await admin.from('pos_order_items').update({ status: 'VOID' }).eq('order_id', orderId).eq('status', 'ACTIVE');
    const { error: oErr } = await admin.from('pos_orders').update({ status: 'VOID', subtotal: 0, grand_total: 0 }).eq('id', orderId);
    if (oErr) {
      console.error('POS void: void order', oErr);
      return fail(500, 'Gagal membatalkan bill.');
    }
    await admin.from('pos_void_logs').insert({
      order_id: orderId,
      order_item_id: null,
      action: 'VOID_BILL',
      qty: (items ?? []).reduce((s: number, i: any) => s + Number(i.qty), 0),
      amount,
      reason,
      requested_by: requestedBy,
      approved_by: leader.id,
      created_at: now,
    });
    return NextResponse.json({ ok: true, order_status: 'VOID', total: 0 });
  }

  // Hitung ulang total bill
  const { data: active } = await admin
    .from('pos_order_items')
    .select('line_total')
    .eq('order_id', orderId)
    .eq('status', 'ACTIVE');
  const total = (active ?? []).reduce((s: number, i: any) => s + Number(i.line_total), 0);
  await admin.from('pos_orders').update({ subtotal: total, grand_total: total }).eq('id', orderId);

  return NextResponse.json({ ok: true, order_status: 'OPEN', total });
}