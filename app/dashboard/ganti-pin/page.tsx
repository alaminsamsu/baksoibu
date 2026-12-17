'use client';

// =====================================================================
// app/dashboard/ganti-pin/page.tsx — Ganti PIN (Fase 0B)
// Wajib dibuka saat login pertama dengan PIN acak / setelah reset PIN.
// =====================================================================

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { KeyRound, Lock, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';

const STAFF_KEY = 'baksoibu_active_staff';

function routeForRole(role: string) {
  const r = (role || '').toUpperCase();
  if (r === 'OWNER' || r === 'HR') return '/dashboard/executive';
  if (r.startsWith('ADMIN')) return '/dashboard/admin';
  if (r === 'PRODUKSI' || r.includes('KITCHEN')) return '/dashboard/production';
  return '/dashboard/outlet';
}

export default function GantiPinPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<any>(null);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    try {
      setStaff(JSON.parse(localStorage.getItem(STAFF_KEY) || 'null'));
    } catch {
      setStaff(null);
    }
  }, []);

  const mustChange = !!staff?.must_change_pin;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!/^\d{6}$/.test(newPin)) return setErrorMsg('PIN baru harus 6 angka.');
    if (newPin !== confirmPin) return setErrorMsg('Ulangi PIN baru tidak sama.');

    setLoading(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Sesi berakhir. Silakan login ulang.');

      const res = await fetch('/api/auth/change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ old_pin: oldPin.trim(), new_pin: newPin }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal mengganti PIN.');

      const updated = { ...(staff || {}), must_change_pin: false };
      localStorage.setItem(STAFF_KEY, JSON.stringify(updated));
      setStaff(updated);
      setDone(true);
      setOldPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengganti PIN.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold tracking-[0.3em] focus:outline-none focus:bg-white focus:border-[#5252ea]';

  return (
    <div className="min-h-screen bg-[#fbfbfe] flex flex-col justify-center items-center p-4 font-sans text-slate-700">
      <div className="max-w-[440px] w-full bg-white p-7 rounded-3xl border border-slate-100 shadow-xs space-y-5">
        <div className="flex items-center gap-2 text-sm font-black text-slate-800">
          <KeyRound className="w-4 h-4 text-[#5252ea]" />
          <span>Ganti PIN</span>
        </div>

        {mustChange && !done && (
          <p className="text-xs font-medium text-slate-500">
            Anda masuk dengan PIN sementara. Buat PIN pribadi 6 angka sebelum melanjutkan.
          </p>
        )}

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-red-600">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {done ? (
          <div className="space-y-4">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>PIN berhasil diganti. Gunakan PIN baru untuk login berikutnya.</span>
            </div>
            <button
              type="button"
              onClick={() => router.replace(routeForRole(staff?.role))}
              className="w-full py-3 bg-[#5252ea] hover:bg-[#4343d6] text-white font-black text-xs rounded-xl flex items-center justify-center gap-2"
            >
              <span>Lanjut ke Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs font-bold">
            {[
              { label: mustChange ? 'PIN SEMENTARA' : 'PIN / PASSWORD LAMA', value: oldPin, set: setOldPin, isOld: true },
              { label: 'PIN BARU (6 ANGKA)', value: newPin, set: setNewPin, isOld: false },
              { label: 'ULANGI PIN BARU', value: confirmPin, set: setConfirmPin, isOld: false },
            ].map((f) => (
              <div key={f.label} className="space-y-1.5">
                <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                  {f.label}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    inputMode={f.isOld ? undefined : 'numeric'}
                    maxLength={f.isOld ? 64 : 6}
                    required
                    value={f.value}
                    onChange={(e) => f.set(f.isOld ? e.target.value : e.target.value.replace(/\D/g, ''))}
                    className={inputClass}
                  />
                </div>
              </div>
            ))}

            <p className="text-[10px] font-medium text-slate-400">
              Hindari PIN mudah ditebak seperti 123456, 111111, atau tanggal lahir.
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2"
            >
              {loading ? 'Menyimpan...' : 'Simpan PIN Baru'}
            </button>

            {!mustChange && (
              <button
                type="button"
                onClick={() => router.back()}
                className="w-full py-2 text-slate-400 font-bold text-xs"
              >
                Batal
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}