// =====================================================================
// app/api/accounts/route.ts — Akun login (Fase 0B)
//
// Hanya OWNER dan HR. Akun HR & Owner hanya bisa dibuat/dikelola oleh Owner.
//
// GET  : semua akun yang boleh dikelola (termasuk staff_profile_id) + role + cabang + catatan aktivitas
// POST :
//   { action: 'create_for_staff', staff_profile_id, username? }  -> akun untuk pegawai di Database Pegawai
//   { action: 'sync_staff', staff_profile_id }                   -> samakan nama/jabatan/outlet/status akun dengan data pegawai
//   { action: 'create', full_name, username, role, location_id } -> akun manajemen tanpa data pegawai (Admin Ops, Produksi, HR)
//   { action: 'reset', user_id }                                 -> PIN acak baru
//   { action: 'set_active', user_id, is_active }                 -> aktif / nonaktif
// PIN baru dibuat acak 6 digit, tampil SEKALI. Pemilik akun wajib menggantinya saat login pertama.
// =====================================================================

import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  adminClient,
  type Caller,
  canManageAccount,
  canManageRole,
  fail,
  getCaller,
  jabatanToUserRole,
  logAccountAction,
  MANAGER_ROLES,
  normRole,
  randomPin,
  suggestUsername,
} from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const USER_FIELDS =
  'id, username, full_name, role, location_id, is_active, must_change_pin, staff_profile_id, auth_id, created_by, created_at';

// ---------- helper ----------
async function deactivateAuth(admin: SupabaseClient, authId: string | null) {
  if (!authId) return;
  const { error } = await admin.auth.admin.deleteUser(authId);
  if (error) console.error('accounts: hapus auth user gagal', error);
}

async function setNewPin(admin: SupabaseClient, userId: string) {
  const pin = randomPin();
  const { error } = await admin.rpc('set_user_pin', {
    p_user_id: userId,
    p_pin: pin,
    p_must_change: true,
  });
  if (error) throw error;
  return pin;
}

async function loadStaff(admin: SupabaseClient, staffId: string) {
  const { data } = await admin
    .from('staff_profiles')
    .select('id, full_name, role, primary_location_id, is_active')
    .eq('id', staffId)
    .maybeSingle();
  if (!data) return null;
  let locationName: string | null = null;
  if (data.primary_location_id) {
    const { data: loc } = await admin
      .from('locations')
      .select('name')
      .eq('id', data.primary_location_id)
      .maybeSingle();
    locationName = loc?.name ?? null;
  }
  return { ...data, location_name: locationName } as any;
}

// ---------- GET ----------
export async function GET(req: Request) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return fail(401, 'Sesi tidak valid. Silakan login ulang.');
  if (!MANAGER_ROLES.includes(caller.role)) {
    return fail(403, 'Hanya Owner dan HR yang dapat mengelola akun.');
  }

  const [{ data: users, error: usersError }, { data: roles }, { data: locations }, { data: logs }] =
    await Promise.all([
      admin.from('users').select(USER_FIELDS).order('username'),
      admin.rpc('user_role_options'),
      admin.from('locations').select('id, name').order('name'),
      admin
        .from('account_logs')
        .select('created_at, actor_username, action, target_username, detail')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

  if (usersError) {
    console.error('accounts GET', usersError);
    return fail(500, 'Gagal memuat daftar akun.');
  }

  const visible = (users ?? [])
    .filter((u: any) => canManageAccount(caller, u))
    .map(({ auth_id, ...rest }: any) => rest);

  const seen = new Set<string>();
  const roleOptions = ((roles as string[] | null) ?? []).filter((r) => {
    const key = normRole(r);
    if (seen.has(key) || !canManageRole(caller, r)) return false;
    seen.add(key);
    return true;
  });

  return NextResponse.json({
    caller: { username: caller.username, role: caller.role },
    users: visible,
    roles: roleOptions,
    locations: locations ?? [],
    logs: logs ?? [],
  });
}

// ---------- POST ----------
export async function POST(req: Request) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return fail(401, 'Sesi tidak valid. Silakan login ulang.');
  if (!MANAGER_ROLES.includes(caller.role)) {
    return fail(403, 'Hanya Owner dan HR yang dapat mengelola akun.');
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Permintaan tidak valid.');
  }
  const action = String(body?.action ?? '');

  try {
    if (action === 'create_for_staff') return await createForStaff(admin, caller, body);
    if (action === 'sync_staff') return await syncStaff(admin, caller, body);
    if (action === 'create') return await createManual(admin, caller, body);
    if (action === 'reset' || action === 'set_active') return await manageExisting(admin, caller, body, action);
    return fail(400, 'Aksi tidak dikenal.');
  } catch (err: any) {
    console.error('accounts POST', action, err);
    return fail(500, 'Terjadi kesalahan di server. Coba lagi.');
  }
}

// Buat akun untuk pegawai di Database Pegawai
async function createForStaff(admin: SupabaseClient, caller: Caller, body: any) {
  const staffId = String(body?.staff_profile_id ?? '');
  if (!staffId) return fail(400, 'Pegawai tidak dipilih.');

  const staff = await loadStaff(admin, staffId);
  if (!staff) return fail(404, 'Data pegawai tidak ditemukan.');
  if (staff.is_active === false) return fail(400, 'Pegawai nonaktif tidak bisa dibuatkan akun.');

  const role = jabatanToUserRole(staff.role);
  if (!role) return fail(400, `Jabatan "${staff.role}" belum bisa dibuatkan akun login.`);
  if (!canManageRole(caller, role)) {
    return fail(403, `Akun jabatan ${String(staff.role).toUpperCase()} hanya bisa dibuat oleh Owner.`);
  }

  const { data: existing } = await admin
    .from('users')
    .select('id')
    .eq('staff_profile_id', staffId)
    .maybeSingle();
  if (existing) return fail(409, 'Pegawai ini sudah punya akun. Gunakan Reset PIN.');

  const locName = staff.location_name ?? null;
  let username = String(body?.username ?? '').trim().toLowerCase();
  if (!username) username = await suggestUsername(admin, staff.full_name || '', locName);
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) {
    return fail(400, 'ID Akun 3–30 karakter: huruf kecil, angka, titik, atau garis bawah.');
  }

  const { data: created, error: insertError } = await admin
    .from('users')
    .insert({
      username,
      full_name: staff.full_name,
      role,
      location_id: staff.primary_location_id ?? null,
      staff_profile_id: staffId,
      pin_code: '!', // sementara, langsung diganti di bawah
      must_change_pin: true,
      is_active: true,
      created_by: caller.username,
    })
    .select('id')
    .single();

  if (insertError || !created) {
    if (insertError?.code === '23505') return fail(409, `ID Akun "${username}" sudah dipakai.`);
    console.error('accounts create_for_staff', insertError);
    return fail(500, 'Gagal membuat akun.');
  }

  const pin = await setNewPin(admin, created.id);
  await logAccountAction(admin, caller, 'BUAT_AKUN', { id: created.id, username },
    `${staff.full_name} · ${String(staff.role).toUpperCase()}`);
  return NextResponse.json({ ok: true, username, full_name: staff.full_name, pin });
}

// Samakan akun dengan data pegawai terbaru (dipanggil setelah edit / nonaktifkan pegawai)
async function syncStaff(admin: SupabaseClient, caller: Caller, body: any) {
  const staffId = String(body?.staff_profile_id ?? '');
  if (!staffId) return fail(400, 'Pegawai tidak dipilih.');

  const staff = await loadStaff(admin, staffId);
  if (!staff) return fail(404, 'Data pegawai tidak ditemukan.');

  const { data: account } = await admin
    .from('users')
    .select('id, username, role, location_id, auth_id, is_active')
    .eq('staff_profile_id', staffId)
    .maybeSingle();
  if (!account) return NextResponse.json({ ok: true, synced: false }); // belum punya akun

  if (!canManageAccount(caller, account)) return fail(403, 'Anda tidak boleh mengelola akun ini.');

  const newRole = jabatanToUserRole(staff.role) ?? account.role;
  if (!canManageRole(caller, newRole)) {
    return fail(403, `Jabatan ${String(staff.role).toUpperCase()} hanya bisa diatur oleh Owner.`);
  }

  const isActive = staff.is_active !== false;
  if (!isActive && account.is_active) await deactivateAuth(admin, account.auth_id);

  const { error } = await admin
    .from('users')
    .update({
      full_name: staff.full_name,
      role: newRole,
      location_id: staff.primary_location_id ?? null,
      is_active: isActive,
      ...(isActive ? {} : { auth_id: null }),
    })
    .eq('id', account.id);
  if (error) {
    console.error('accounts sync_staff', error);
    return fail(500, 'Data pegawai tersimpan, tetapi akun login gagal diperbarui.');
  }

  if (account.is_active !== isActive) {
    await logAccountAction(admin, caller, isActive ? 'AKTIFKAN' : 'NONAKTIFKAN', account, 'mengikuti Database Pegawai');
  }
  return NextResponse.json({ ok: true, synced: true });
}

// Akun manajemen tanpa data pegawai (Admin Ops, Produksi, HR)
async function createManual(admin: SupabaseClient, caller: Caller, body: any) {
  const fullName = String(body?.full_name ?? '').trim().replace(/\s+/g, ' ');
  const username = String(body?.username ?? '').trim().toLowerCase();
  const role = String(body?.role ?? '').trim();
  const locationId = body?.location_id ? String(body.location_id) : null;

  if (fullName.length < 2 || fullName.length > 60) return fail(400, 'Isi nama lengkap (2–60 karakter).');
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) {
    return fail(400, 'ID Akun 3–30 karakter: huruf kecil, angka, titik, atau garis bawah.');
  }
  if (!role) return fail(400, 'Pilih role.');
  if (!canManageRole(caller, role)) {
    return fail(403, `Akun ${String(role).toUpperCase()} hanya bisa dibuat oleh Owner.`);
  }

  const { data: created, error: insertError } = await admin
    .from('users')
    .insert({
      username,
      full_name: fullName,
      role,
      location_id: locationId,
      pin_code: '!',
      must_change_pin: true,
      is_active: true,
      created_by: caller.username,
    })
    .select('id')
    .single();

  if (insertError || !created) {
    if (insertError?.code === '23505') return fail(409, `ID Akun "${username}" sudah dipakai.`);
    console.error('accounts create', insertError);
    return fail(500, 'Gagal membuat akun. Pastikan role valid.');
  }

  const pin = await setNewPin(admin, created.id);
  await logAccountAction(admin, caller, 'BUAT_AKUN', { id: created.id, username },
    `${fullName} · ${String(role).toUpperCase()}`);
  return NextResponse.json({ ok: true, username, full_name: fullName, pin });
}

// Reset PIN / aktif-nonaktif untuk akun yang sudah ada
async function manageExisting(admin: SupabaseClient, caller: Caller, body: any, action: string) {
  const userId = String(body?.user_id ?? '');
  if (!userId) return fail(400, 'Akun tidak dipilih.');

  const { data: target } = await admin
    .from('users')
    .select('id, username, full_name, role, location_id, auth_id, is_active')
    .eq('id', userId)
    .single();
  if (!target) return fail(404, 'Akun tidak ditemukan.');
  if (!canManageAccount(caller, target)) return fail(403, 'Anda tidak boleh mengelola akun ini.');

  if (action === 'reset') {
    if (!target.is_active) return fail(400, 'Akun nonaktif tidak bisa di-reset.');
    const pin = await setNewPin(admin, target.id);
    await admin.from('login_attempts').delete().eq('username', target.username);
    await logAccountAction(admin, caller, 'RESET_PIN', target);
    return NextResponse.json({ ok: true, username: target.username, full_name: target.full_name, pin });
  }

  // set_active
  const isActive = !!body?.is_active;
  if (target.id === caller.id && !isActive) return fail(400, 'Anda tidak bisa menonaktifkan akun sendiri.');
  if (!isActive) await deactivateAuth(admin, target.auth_id);
  const { error } = await admin
    .from('users')
    .update({ is_active: isActive, ...(isActive ? {} : { auth_id: null }) })
    .eq('id', target.id);
  if (error) {
    console.error('accounts set_active', error);
    return fail(500, 'Gagal mengubah status akun.');
  }
  await logAccountAction(admin, caller, isActive ? 'AKTIFKAN' : 'NONAKTIFKAN', target);
  return NextResponse.json({ ok: true });
}