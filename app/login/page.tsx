'use client';

// =====================================================================
// app/login/page.tsx — Login Bakso Ibu (Fase 0B, versi sederhana)
// Satu form untuk semua orang: ID Akun + PIN.
// Peran & tujuan dashboard ditentukan otomatis dari akun.
// =====================================================================

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { ShieldCheck, User, Lock, ArrowRight, AlertCircle } from 'lucide-react';

// Login lewat server (app/api/auth/login/route.ts), lalu simpan sesi Supabase Auth
async function signInViaServer(payload: Record<string, string>) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || 'Gagal masuk ke sistem.');
  }
  const { error } = await supabase.auth.setSession(json.session);
  if (error) {
    throw new Error('Gagal menyimpan sesi login. Coba lagi.');
  }
  return json as { user: any };
}

// Nama outlet dibaca setelah login (sesi sudah aktif)
async function getLocationName(locationId: string | null) {
  if (!locationId) return null;
  const { data } = await supabase.from('locations').select('name').eq('id', locationId).maybeSingle();
  return data?.name ?? null;
}

function routeForRole(role: string) {
  const r = (role || '').toUpperCase();
  if (r === 'OWNER' || r === 'HR') return '/dashboard/executive';
  if (r.startsWith('ADMIN')) return '/dashboard/admin';
  if (r === 'PRODUKSI' || r.includes('KITCHEN')) return '/dashboard/production';
  return '/dashboard/outlet'; // LEADER & crew
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      if (!username.trim()) throw new Error('Silakan isi ID Akun Anda.');
      if (!pin.trim()) throw new Error('Silakan masukkan PIN Anda.');

      const { user } = await signInViaServer({
        username: username.trim().toLowerCase(),
        pin: pin.trim(),
      });

      const accountRole = String(user.role || '').toUpperCase();
      const displayName = user.full_name || user.username;
      const isOutletStaff = accountRole === 'CREW' || accountRole === 'LEADER';

      // Kasir, Kitchen, Runner, Leader wajib terhubung ke satu outlet
      if (isOutletStaff && !user.location_id) {
        await supabase.auth.signOut();
        throw new Error('Akun Anda belum terhubung ke outlet. Hubungi HR.');
      }

      const locationName = await getLocationName(user.location_id);
      let sessionData: Record<string, any>;

      if (accountRole === 'CREW') {
        // Format lama dashboard outlet: id = outlet.
        // KASIR tetap 'KASIR' (akses rekap kas seperti sekarang); KITCHEN / RUNNER tetap 'CREW'.
        const position = String(user.position || '').toUpperCase();
        sessionData = {
          id: user.location_id,
          user_id: user.id,
          username: displayName,
          active_staff_name: displayName,
          role: position === 'KASIR' ? 'KASIR' : 'CREW',
          position: position || null,
          account_role: accountRole,
          location_id: user.location_id,
          location_name: locationName || 'Outlet Cabang',
          must_change_pin: !!user.must_change_pin,
        };
      } else {
        // Leader, Produksi, Admin, HR, Owner — format sama seperti sebelumnya
        sessionData = {
          id: user.id,
          username: user.username,
          active_staff_name: String(displayName).toUpperCase(),
          user_id: user.id,
          role: user.role,
          location_id: user.location_id || null,
          location_name: locationName || 'Pusat',
          must_change_pin: !!user.must_change_pin,
        };
      }

      localStorage.setItem('baksoibu_active_staff', JSON.stringify(sessionData));
      setPin('');

      // Login pertama dengan PIN acak / setelah reset → wajib buat PIN sendiri
      if (user.must_change_pin) {
        router.push('/dashboard/ganti-pin');
        return;
      }
      router.push(routeForRole(accountRole));
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]';

  return (
    <div className="min-h-screen bg-[#fbfbfe] flex flex-col justify-center items-center p-4 font-sans text-slate-700">
      <div className="max-w-[420px] w-full space-y-6">
        {/* Header Logo */}
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-2">
            <img src="/logo.png" alt="Logo Bakso Ibu" className="w-20 h-20 object-contain drop-shadow-sm" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Bakso Ibu ERP</h1>
          <p className="text-xs font-medium text-slate-400">Masuk dengan ID Akun dan PIN pribadi Anda</p>
        </div>

        {/* Card Form */}
        <div className="bg-white p-7 rounded-3xl border border-slate-100 shadow-xs space-y-5">
          <div className="flex items-center gap-2 text-sm font-black text-slate-800">
            <ShieldCheck className="w-4 h-4 text-[#5252ea]" />
            <span>Masuk ke Sistem</span>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-red-600">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 text-xs font-bold">
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                ID AKUN
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="misal: putri.btp"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                PIN
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••••"
                  className={inputClass}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 transition-all mt-2"
            >
              <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-[11px] font-medium text-slate-400 text-center">
            Lupa PIN? Minta HR untuk reset PIN Anda.
          </p>
        </div>
      </div>
    </div>
  );
}