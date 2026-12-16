// =====================================================================
// lib/serverAuth.ts — helper KHUSUS SERVER untuk route /api (Fase 0B)
// Jangan di-import dari komponen 'use client'.
// =====================================================================

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { randomInt } from 'crypto';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export type Caller = {
  id: string;
  username: string;
  role: string; // dinormalisasi: OWNER, HR, ADMIN, LEADER, PRODUKSI, CREW
  location_id: string | null;
};

export function adminClient(): SupabaseClient {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_URL belum diisi');
  }
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

// Membaca siapa yang memanggil dari header Authorization: Bearer <access_token>
export async function getCaller(req: Request, admin: SupabaseClient): Promise<Caller | null> {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;

  const { data: row } = await admin
    .from('users')
    .select('id, username, role, location_id, is_active')
    .eq('auth_id', data.user.id)
    .single();

  if (!row || row.is_active === false) return null;

  return {
    id: row.id,
    username: row.username,
    role: normRole(row.role),
    location_id: row.location_id ?? null,
  };
}

// PIN acak 6 digit yang tidak lemah
export function randomPin(): string {
  let pin = '';
  do {
    pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
  } while (isWeakPin(pin));
  return pin;
}

export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true; // 000000, 111111, ...
  const asc = '0123456789';
  const desc = '9876543210';
  return asc.includes(pin) || desc.includes(pin); // 123456, 654321, ...
}

// Nilai role di database: owner, admin_ops, kitchen_prod, leader, crew, HR, LEADER
// Dinormalisasi agar aturan akses tidak bergantung huruf besar/kecil.
export function normRole(role: unknown): string {
  const r = String(role ?? '').trim().toUpperCase();
  if (r.startsWith('ADMIN')) return 'ADMIN';
  if (r.includes('KITCHEN') || r.startsWith('PRODUKSI')) return 'PRODUKSI';
  return r;
}

// =====================================================================
// Aturan siapa boleh mengelola akun siapa
//   OWNER : semua akun
//   HR    : semua kecuali Owner dan HR (akun HR hanya dibuat Owner)
//   Lainnya (Leader, crew, dll): tidak mengelola akun, hanya ganti PIN sendiri
// =====================================================================
export const CREW_ROLE = 'CREW';
export const MANAGER_ROLES = ['OWNER', 'HR'];

export function canManageRole(caller: Caller, targetRole: unknown): boolean {
  const target = normRole(targetRole);
  if (caller.role === 'OWNER') return true;
  if (caller.role === 'HR') return target !== 'OWNER' && target !== 'HR';
  return false;
}

// Jabatan di Database Pegawai -> nilai role akun login (enum di tabel users)
//   KASIR / KITCHEN / RUNNER / CREW -> crew   (akses ERP tetap Dashboard Outlet)
//   LEADER -> leader · HR -> HR · ADMIN -> admin_ops
export function jabatanToUserRole(jabatan: unknown): string | null {
  const j = String(jabatan ?? '').trim().toUpperCase();
  if (['KASIR', 'KITCHEN', 'RUNNER', 'CREW'].includes(j)) return 'crew';
  if (j === 'LEADER') return 'leader';
  if (j === 'HR') return 'HR';
  if (j === 'ADMIN') return 'admin_ops';
  return null;
}

// ID Akun otomatis: kata pertama nama lengkap + singkatan outlet, contoh "putri.btp"
export async function suggestUsername(
  admin: SupabaseClient,
  fullName: string,
  locationName: string | null
): Promise<string> {
  const first = (fullName.trim().split(/\s+/)[0] || 'staf')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 16) || 'staf';
  const loc = String(locationName ?? '')
    .toLowerCase()
    .replace(/^outlet\s+/, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 10);
  const base = loc ? `${first}.${loc}` : first;
  const { data } = await admin.from('users').select('username').ilike('username', `${base}%`);
  const taken = new Set((data ?? []).map((r: any) => String(r.username).toLowerCase()));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  }
  return `${base}${Date.now() % 10000}`;
}

// Untuk akun yang sudah ada
export function canManageAccount(
  caller: Caller,
  target: { role: unknown; location_id: string | null }
): boolean {
  return canManageRole(caller, target.role);
}

// Catatan aktivitas akun (siapa membuat / reset / menonaktifkan akun siapa)
export async function logAccountAction(
  admin: SupabaseClient,
  caller: Caller,
  action: string,
  target: { id: string; username: string },
  detail?: string
) {
  const { error } = await admin.from('account_logs').insert({
    actor_id: caller.id,
    actor_username: caller.username,
    actor_role: caller.role,
    action,
    target_id: target.id,
    target_username: target.username,
    detail: detail ?? null,
  });
  if (error) console.error('account_logs insert', error);
}