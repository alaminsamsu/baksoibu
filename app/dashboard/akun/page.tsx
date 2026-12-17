'use client';

// =====================================================================
// app/dashboard/akun/page.tsx — Kelola Akun (Fase 0B)
// Owner : semua akun (termasuk membuat akun HR)
// HR    : semua akun kecuali HR & Owner
// Akun crew & leader dibuat dari Database Pegawai (Portal HR).
// =====================================================================

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import {
  Users,
  UserPlus,
  KeyRound,
  Power,
  AlertCircle,
  ArrowLeft,
  Copy,
  CheckCircle2,
} from 'lucide-react';

type Account = {
  id: string;
  username: string;
  full_name: string | null;
  role: string;
  location_id: string | null;
  is_active: boolean;
  must_change_pin: boolean;
};

type Loc = { id: string; name: string };
type Log = {
  created_at: string;
  actor_username: string;
  action: string;
  target_username: string;
  detail: string | null;
};

const ACTION_LABEL: Record<string, string> = {
  BUAT_AKUN: 'membuat akun',
  RESET_PIN: 'reset PIN',
  NONAKTIFKAN: 'menonaktifkan',
  AKTIFKAN: 'mengaktifkan',
};

function fmtTime(iso: string) {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function authedFetch(input: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sesi berakhir. Silakan login ulang.');
  const res = await fetch(input, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Permintaan gagal.');
  return json;
}

export default function KelolaAkunPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [locations, setLocations] = useState<Loc[]>([]);
  const [callerRole, setCallerRole] = useState('');
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // form akun baru
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [creating, setCreating] = useState(false);

  // PIN yang tampil sekali
  const [shownPin, setShownPin] = useState<{ username: string; pin: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const locName = useMemo(() => {
    const m: Record<string, string> = {};
    locations.forEach((l) => (m[l.id] = l.name));
    return m;
  }, [locations]);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const json = await authedFetch('/api/accounts');
      setAccounts(json.users || []);
      setRoles(json.roles || []);
      setLocations(json.locations || []);
      setCallerRole(json.caller?.role || '');
      setLogs(json.logs || []);
      if (!newRole && json.roles?.length) setNewRole(json.roles[0]);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [newRole]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setCreating(true);
    try {
      const json = await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          full_name: newFullName.trim(),
          username: newUsername.trim().toLowerCase(),
          role: newRole,
          location_id: newLocation || null,
        }),
      });
      setShownPin({ username: json.full_name ? `${json.full_name} (${json.username})` : json.username, pin: json.pin });
      setCopied(false);
      setNewFullName('');
      setNewUsername('');
      await load();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleReset = async (acc: Account) => {
    if (!confirm(`Reset PIN untuk ${acc.full_name || acc.username}? PIN lama langsung tidak berlaku.`)) return;
    setBusyId(acc.id);
    setErrorMsg(null);
    try {
      const json = await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'reset', user_id: acc.id }),
      });
      setShownPin({ username: json.username, pin: json.pin });
      setCopied(false);
      await load();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (acc: Account) => {
    const next = !acc.is_active;
    if (
      !next &&
      !confirm(`Nonaktifkan ${acc.username}? Akun ini langsung keluar dari semua perangkat.`)
    )
      return;
    setBusyId(acc.id);
    setErrorMsg(null);
    try {
      await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'set_active', user_id: acc.id, is_active: next }),
      });
      await load();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const copyPin = async () => {
    if (!shownPin) return;
    try {
      await navigator.clipboard.writeText(shownPin.pin);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const fieldClass =
    'w-full px-3 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]';

  return (
    <div className="min-h-screen bg-[#fbfbfe] p-4 md:p-8 font-sans text-slate-700">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-lg font-black text-slate-900">
            <Users className="w-5 h-5 text-[#5252ea]" />
            <span>Kelola Akun</span>
          </div>
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali
          </button>
        </div>

        <p className="text-xs font-medium text-slate-500">
          Akun Kasir, Kitchen, Runner, dan Leader dibuat dari Database Pegawai di Portal HR.
          Halaman ini untuk akun manajemen (HR, Admin Ops, Produksi) dan untuk reset PIN.
        </p>
        {callerRole === 'HR' && (
          <p className="text-xs font-medium text-slate-500">
            Akun HR dan Owner hanya dapat dibuat oleh Owner.
          </p>
        )}

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-red-600">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* PIN tampil sekali */}
        {shownPin && (
          <div className="bg-amber-50 border border-amber-200 rounded-3xl p-5 space-y-3">
            <p className="text-xs font-black text-amber-800">
              PIN untuk {shownPin.username} — hanya ditampilkan sekali
            </p>
            <div className="flex items-center gap-3">
              <span className="text-3xl font-black tracking-[0.4em] text-slate-900">
                {shownPin.pin}
              </span>
              <button
                type="button"
                onClick={copyPin}
                className="flex items-center gap-1 px-3 py-1.5 bg-white border border-amber-200 rounded-xl text-xs font-bold text-amber-800"
              >
                {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Tersalin' : 'Salin'}
              </button>
            </div>
            <p className="text-[11px] font-medium text-amber-700">
              Berikan langsung ke staf (jangan lewat grup). Staf wajib membuat PIN sendiri saat
              login pertama.
            </p>
            <button
              type="button"
              onClick={() => setShownPin(null)}
              className="text-xs font-bold text-amber-800 underline"
            >
              Sudah dicatat, tutup
            </button>
          </div>
        )}

        {/* Form akun baru */}
        <form
          onSubmit={handleCreate}
          className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4 text-xs font-bold"
        >
          <div className="flex items-center gap-2 text-sm font-black text-slate-800">
            <UserPlus className="w-4 h-4 text-[#5252ea]" />
            <span>Buat Akun Baru</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                Nama Lengkap
              </label>
              <input
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="contoh: Nurul Hikmah"
                className={fieldClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                ID Akun
              </label>
              <input
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                placeholder="contoh: nurul.hr"
                className={fieldClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                Role
              </label>
              <select
                required
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className={fieldClass}
              >
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                Cabang
              </label>
              <select
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className={fieldClass}
              >
                <option value="">Pusat / tanpa cabang</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={creating || !roles.length}
            className="w-full md:w-auto px-6 py-2.5 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white font-black rounded-xl"
          >
            {creating ? 'Membuat...' : 'Buat Akun & PIN Acak'}
          </button>
        </form>

        {/* Daftar akun */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-xs overflow-hidden">
          {loading ? (
            <p className="p-5 text-xs font-bold text-slate-400">Memuat akun...</p>
          ) : accounts.length === 0 ? (
            <p className="p-5 text-xs font-bold text-slate-400">Belum ada akun yang bisa Anda kelola.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[#f6f8fc] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="text-left p-3">Nama / ID Akun</th>
                  <th className="text-left p-3">Role</th>
                  <th className="text-left p-3">Cabang</th>
                  <th className="text-left p-3">Status</th>
                  <th className="text-right p-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id} className="border-t border-slate-100">
                    <td className="p-3">
                      <div className="font-black text-slate-800">{acc.full_name || acc.username}</div>
                      <div className="text-[11px] text-slate-400">{acc.username}</div>
                    </td>
                    <td className="p-3 font-bold">{String(acc.role).toUpperCase().replace('_', ' ')}</td>
                    <td className="p-3">{acc.location_id ? locName[acc.location_id] || '-' : 'Pusat'}</td>
                    <td className="p-3">
                      {!acc.is_active ? (
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500 font-bold">
                          Nonaktif
                        </span>
                      ) : acc.must_change_pin ? (
                        <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 font-bold">
                          Belum ganti PIN
                        </span>
                      ) : (
                        <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold">
                          Aktif
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === acc.id || !acc.is_active}
                          onClick={() => handleReset(acc)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Reset PIN
                        </button>
                        <button
                          type="button"
                          disabled={busyId === acc.id}
                          onClick={() => handleToggle(acc)}
                          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-bold disabled:opacity-40 ${
                            acc.is_active
                              ? 'border-red-200 text-red-600 hover:bg-red-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" /> {acc.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Catatan aktivitas */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-xs p-5 space-y-3">
          <div className="text-sm font-black text-slate-800">Catatan Aktivitas Akun</div>
          {logs.length === 0 ? (
            <p className="text-xs font-bold text-slate-400">Belum ada aktivitas.</p>
          ) : (
            <ul className="space-y-2">
              {logs.map((l, i) => (
                <li key={i} className="text-xs text-slate-600 flex gap-3">
                  <span className="text-slate-400 w-28 shrink-0">{fmtTime(l.created_at)}</span>
                  <span>
                    <b className="text-slate-800">{l.actor_username}</b> {ACTION_LABEL[l.action] || l.action}{' '}
                    <b className="text-slate-800">{l.target_username}</b>
                    {l.detail ? <span className="text-slate-400"> · {l.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}