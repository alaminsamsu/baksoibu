'use client';

// =====================================================================
// app/pos/kasir/page.tsx — Pintu Kasir di tablet outlet
// 1. Kasir / Leader masuk dengan ID + PIN
// 2. Buka Kas: isi modal awal (laci kas tercatat atas nama kasir)
// 3. Kas terbuka -> lanjut ke layar transaksi (Langkah 5)
// =====================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, getPosDevice, type PosDevice } from '@/lib/posClient';
import { ArrowLeft, User, Lock, AlertCircle, Wallet, LogOut, ShoppingBag, Clock } from 'lucide-react';

const CASHIER_KEY = 'baksoibu_pos_cashier';
const TZ = 'Asia/Makassar';

type Cashier = { id: string; username: string; full_name: string; role: string };
type CashShift = {
  id: string;
  opened_by: string;
  opened_by_name: string | null;
  opened_at: string;
  opening_cash: number;
  operational_date: string;
};

const rupiah = (n: number) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const todayWita = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export default function PosKasirPage() {
  const router = useRouter();
  const [device, setDevice] = useState<PosDevice | null>(null);
  const [cashier, setCashier] = useState<Cashier | null>(null);
  const [shift, setShift] = useState<CashShift | null>(null);
  const [checking, setChecking] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // form login
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  // form buka kas
  const [openingCash, setOpeningCash] = useState('');

  const loadShift = useCallback(async (dev: PosDevice) => {
    const { data, error } = await posSupabase
      .from('pos_shifts')
      .select('id, opened_by, opened_by_name, opened_at, opening_cash, operational_date')
      .eq('location_id', dev.location_id)
      .eq('status', 'OPEN')
      .maybeSingle();
    if (error) {
      console.error(error);
      setErrorMsg('Gagal memuat data kas. Periksa internet lalu muat ulang.');
    }
    setShift((data as CashShift) ?? null);
  }, []);

  useEffect(() => {
    const d = getPosDevice();
    posSupabase.auth.getSession().then(async ({ data }) => {
      if (!d || !data.session) {
        router.replace('/pos/setup');
        return;
      }
      setDevice(d);
      try {
        setCashier(JSON.parse(localStorage.getItem(CASHIER_KEY) || 'null'));
      } catch {
        setCashier(null);
      }
      await loadShift(d);
      setChecking(false);
    });
  }, [router, loadShift]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const { data } = await posSupabase.auth.getSession();
      const res = await fetch('/api/pos/staff-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ username: username.trim().toLowerCase(), pin: pin.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal masuk.');
      localStorage.setItem(CASHIER_KEY, JSON.stringify(json.staff));
      setCashier(json.staff);
      setUsername('');
      setPin('');
      if (device) await loadShift(device);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal masuk.');
    } finally {
      setBusy(false);
    }
  };

  const logoutCashier = () => {
    localStorage.removeItem(CASHIER_KEY);
    setCashier(null);
    setErrorMsg(null);
  };

  const handleOpenCash = async () => {
    if (!device || !cashier) return;
    const amount = Number(openingCash.replace(/\D/g, ''));
    if (!amount && !confirm('Modal awal Rp 0. Yakin buka kas tanpa uang modal?')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const { data, error } = await posSupabase
        .from('pos_shifts')
        .insert({
          location_id: device.location_id,
          device_id: device.id,
          operational_date: todayWita(),
          opened_by: cashier.id,
          opened_by_name: cashier.full_name,
          opened_at: new Date().toISOString(),
          opening_cash: amount,
          status: 'OPEN',
          is_pilot: true,
        })
        .select('id, opened_by, opened_by_name, opened_at, opening_cash, operational_date')
        .single();
      if (error) {
        if (error.code === '23505') {
          await loadShift(device);
          throw new Error('Kas outlet ini sudah dibuka orang lain.');
        }
        throw error;
      }
      setShift(data as CashShift);
      setOpeningCash('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuka kas.');
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full pl-11 pr-4 py-3.5 bg-[#f6f8fc] border border-slate-200/60 rounded-2xl text-base text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]';

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center text-sm font-bold text-slate-400">Memuat...</div>;
  }

  const myShift = shift && cashier && shift.opened_by === cashier.id;
  const otherShift = shift && cashier && shift.opened_by !== cashier.id;

  return (
    <div className="min-h-screen bg-[#f8f9fd] font-sans text-slate-800 flex flex-col">
      <header className="bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => router.push('/pos')}
          className="flex items-center gap-2 text-sm font-black text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-5 h-5" /> Kembali
        </button>
        <div className="text-center">
          <div className="text-lg font-black text-slate-900">Kasir · {device?.location_name}</div>
          {cashier && <div className="text-xs font-bold text-slate-400">{cashier.full_name} · {cashier.role}</div>}
        </div>
        {cashier ? (
          <button
            type="button"
            onClick={logoutCashier}
            className="flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-red-600"
          >
            <LogOut className="w-4 h-4" /> Keluar Kasir
          </button>
        ) : (
          <span className="w-24" />
        )}
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-sm font-bold text-red-600">
              <AlertCircle className="w-5 h-5 shrink-0" /> {errorMsg}
            </div>
          )}

          {/* 1. Belum ada kasir yang masuk */}
          {!cashier && (
            <form onSubmit={handleLogin} className="bg-white p-7 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <div className="text-xl font-black text-slate-900">Masuk Kasir</div>
              <p className="text-xs font-semibold text-slate-400">Khusus Kasir dan Leader. Pakai ID Akun dan PIN pribadi.</p>
              <div className="relative">
                <User className="absolute left-4 top-4 w-5 h-5 text-slate-400" />
                <input
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ID Akun (misal: nur.btp)"
                  className={inputClass}
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-4 top-4 w-5 h-5 text-slate-400" />
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="PIN"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-4 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white rounded-2xl text-base font-black"
              >
                {busy ? 'Memeriksa...' : 'Masuk'}
              </button>
            </form>
          )}

          {/* 2. Kasir masuk, kas belum dibuka */}
          {cashier && !shift && (
            <div className="bg-white p-7 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-xl font-black text-slate-900">
                <Wallet className="w-6 h-6 text-[#5252ea]" /> Buka Kas
              </div>
              <p className="text-xs font-semibold text-slate-400">
                Hitung uang di laci, lalu isi jumlah modal awal. Kas akan tercatat atas nama {cashier.full_name}.
              </p>
              <div className="relative">
                <span className="absolute left-4 top-3.5 text-base font-black text-slate-400">Rp</span>
                <input
                  inputMode="numeric"
                  value={openingCash ? Number(openingCash).toLocaleString('id-ID') : ''}
                  onChange={(e) => setOpeningCash(e.target.value.replace(/\D/g, ''))}
                  placeholder="0"
                  className="w-full pl-12 pr-4 py-3.5 bg-[#f6f8fc] border border-slate-200/60 rounded-2xl text-2xl text-slate-900 font-black focus:outline-none focus:bg-white focus:border-[#5252ea]"
                />
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[100000, 200000, 300000, 500000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOpeningCash(String(v))}
                    className="py-2.5 rounded-xl border border-slate-200 text-xs font-black text-slate-600 hover:border-[#5252ea]"
                  >
                    {v / 1000}rb
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleOpenCash}
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-base font-black"
              >
                {busy ? 'Membuka kas...' : 'Buka Kas'}
              </button>
            </div>
          )}

          {/* 3. Kas sedang dibuka oleh kasir lain */}
          {otherShift && shift && (
            <div className="bg-white p-7 rounded-3xl border border-amber-200 shadow-sm space-y-3">
              <div className="text-xl font-black text-slate-900">Kas sedang dipakai</div>
              <p className="text-sm font-semibold text-slate-500">
                Kas outlet ini masih dibuka oleh <b className="text-slate-900">{shift.opened_by_name || 'kasir lain'}</b> sejak{' '}
                {fmtTime(shift.opened_at)} dengan modal {rupiah(shift.opening_cash)}.
              </p>
              <p className="text-sm font-semibold text-slate-500">
                Minta {shift.opened_by_name || 'kasir tersebut'} melakukan <b>Tutup Kas</b> dulu sebelum kamu membuka kas baru.
              </p>
            </div>
          )}

          {/* 4. Kas milik kasir ini sudah terbuka */}
          {myShift && shift && (
            <div className="bg-white p-7 rounded-3xl border border-emerald-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-xl font-black text-emerald-700">
                <Wallet className="w-6 h-6" /> Kas Terbuka
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 bg-slate-50 rounded-2xl">
                  <div className="text-[11px] font-black text-slate-400 uppercase">Dibuka</div>
                  <div className="font-black text-slate-900 flex items-center gap-1">
                    <Clock className="w-4 h-4" /> {fmtTime(shift.opened_at)}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl">
                  <div className="text-[11px] font-black text-slate-400 uppercase">Modal awal</div>
                  <div className="font-black text-slate-900">{rupiah(shift.opening_cash)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push('/pos/transaksi')}
                className="w-full py-4 bg-[#5252ea] hover:bg-[#4343d6] text-white rounded-2xl text-base font-black flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-5 h-5" /> Mulai Transaksi
              </button>
              <p className="text-[11px] font-semibold text-slate-400 text-center">
                Layar transaksi sedang dibangun (Langkah 5).
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}