'use client';

// =====================================================================
// app/pos/setup/page.tsx — Pasang tablet sebagai "perangkat outlet"
// Dilakukan sekali oleh Owner / HR. Setelah itu tablet tetap dalam mode outlet.
// =====================================================================

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, POS_DEVICE_KEY } from '@/lib/posClient';
import { Tablet, KeyRound, AlertCircle, ArrowRight } from 'lucide-react';

export default function PosSetupPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/pos/device-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_code: code, secret }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memasang tablet.');

      const { error } = await posSupabase.auth.setSession(json.session);
      if (error) throw new Error('Gagal menyimpan sesi tablet. Coba lagi.');

      localStorage.setItem(POS_DEVICE_KEY, JSON.stringify(json.device));
      router.replace('/pos');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memasang tablet.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full pl-10 pr-4 py-3 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-black tracking-widest uppercase focus:outline-none focus:bg-white focus:border-[#5252ea]';

  return (
    <div className="min-h-screen bg-[#fbfbfe] flex items-center justify-center p-4 font-sans text-slate-700">
      <div className="max-w-[420px] w-full space-y-6">
        <div className="text-center space-y-2">
          <img src="/logo.png" alt="Bakso Ibu" className="w-20 h-20 object-contain mx-auto" />
          <h1 className="text-2xl font-black text-slate-900">Pasang Tablet Outlet</h1>
          <p className="text-xs font-medium text-slate-400">
            Dilakukan sekali oleh Owner / HR. Kode didapat saat tablet didaftarkan.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white p-7 rounded-3xl border border-slate-100 shadow-xs space-y-4 text-xs font-bold">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-red-600">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">Kode Perangkat</label>
            <div className="relative">
              <Tablet className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="BTP-01"
                autoCapitalize="characters"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">Kode Rahasia</label>
            <div className="relative">
              <KeyRound className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                required
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="••••••••"
                className={inputClass}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white font-black text-sm rounded-xl flex items-center justify-center gap-2"
          >
            {loading ? 'Memasang...' : 'Pasang Tablet'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}