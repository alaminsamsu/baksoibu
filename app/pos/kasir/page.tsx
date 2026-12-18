'use client';

// =====================================================================
// app/pos/kasir/page.tsx — Pintu Kasir di tablet outlet
// 1. Kasir / Leader masuk dengan ID + PIN
// 2. Buka Kas: isi modal awal (laci kas tercatat atas nama kasir)
// 3. Kas terbuka -> lanjut ke layar transaksi
// 4. Tutup Kas: rekap penjualan shift, hitung uang di laci, selisih tercatat
// =====================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, getPosDevice, type PosDevice } from '@/lib/posClient';
import { ArrowLeft, User, Lock, AlertCircle, Wallet, LogOut, ShoppingBag, Clock, LockKeyhole, Printer, CheckCircle2 } from 'lucide-react';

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

type Recap = {
  dayCount: number;
  daySales: number;
  orderCount: number;
  openBills: number;
  sales: number;
  byMethod: Record<string, number>;
  cashSales: number;
  expenses: number;
  expected: number;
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
  // tutup kas
  const [closing, setClosing] = useState(false);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [countedCash, setCountedCash] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [closedReport, setClosedReport] = useState<string | null>(null);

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

  // ---------- Tutup Kas ----------
  const loadRecap = async () => {
    if (!shift || !device) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const { data: ords, error: oErr } = await posSupabase
        .from('pos_orders')
        .select('id, status, grand_total')
        .eq('shift_id', shift.id);
      if (oErr) throw oErr;
      const paid = (ords ?? []).filter((o: any) => o.status === 'PAID');
      const openBills = (ords ?? []).filter((o: any) => o.status === 'OPEN').length;

      const byMethod: Record<string, number> = {};
      if (paid.length) {
        const { data: pays, error: pErr } = await posSupabase
          .from('pos_payments')
          .select('method, amount')
          .in('order_id', paid.map((o: any) => o.id));
        if (pErr) throw pErr;
        (pays ?? []).forEach((p: any) => {
          byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
        });
      }
      const { data: exps } = await posSupabase.from('pos_shift_expenses').select('amount').eq('shift_id', shift.id);
      const expenses = (exps ?? []).reduce((sum: number, e: any) => sum + Number(e.amount), 0);

      const sales = paid.reduce((sum: number, o: any) => sum + Number(o.grand_total), 0);
      const cashSales = byMethod['CASH'] || 0;

      // TC & APC sepanjang hari ini (semua kas di outlet ini)
      const { data: dayOrders } = await posSupabase
        .from('pos_orders')
        .select('grand_total')
        .eq('location_id', device.location_id)
        .eq('operational_date', shift.operational_date)
        .eq('status', 'PAID');
      const dayCount = (dayOrders ?? []).length;
      const daySales = (dayOrders ?? []).reduce((sum: number, o: any) => sum + Number(o.grand_total), 0);

      setRecap({
        dayCount,
        daySales,
        orderCount: paid.length,
        openBills,
        sales,
        byMethod,
        cashSales,
        expenses,
        expected: Number(shift.opening_cash) + cashSales - expenses,
      });
      setClosing(true);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat rekap kas.');
    } finally {
      setBusy(false);
    }
  };

  const methodLabel = (code: string) =>
    code === 'CASH' ? 'Tunai' : code === 'QRIS_MANDIRI' ? 'QRIS Mandiri' : code.replace(/_/g, ' ');

  const handleCloseCash = async () => {
    if (!shift || !recap || !cashier || !device) return;
    if (recap.openBills > 0) return setErrorMsg(`Masih ada ${recap.openBills} bill belum dibayar. Selesaikan dulu sebelum tutup kas.`);
    if (countedCash === '') return setErrorMsg('Isi jumlah uang yang ada di laci.');
    const counted = Number(countedCash);
    const diff = counted - recap.expected;
    if (diff !== 0 && !closeNote.trim()) return setErrorMsg('Ada selisih kas. Tulis keterangan singkat.');
    if (!confirm(`Tutup kas dengan uang di laci ${rupiah(counted)}?`)) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const closedAt = new Date().toISOString();
      const { error } = await posSupabase
        .from('pos_shifts')
        .update({
          closed_by: cashier.id,
          closed_at: closedAt,
          expected_cash: recap.expected,
          counted_cash: counted,
          cash_difference: diff,
          status: 'CLOSED',
          notes: closeNote.trim() || null,
        })
        .eq('id', shift.id)
        .eq('status', 'OPEN');
      if (error) throw error;

      const W = 32;
      const lr = (l: string, r: string) => l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;
      const num = (n: number) => Math.round(n).toLocaleString('id-ID');
      const lines = [
        '        REKAP TUTUP KAS',
        `        ${device.location_name}`,
        '-'.repeat(W),
        lr('Kasir', (shift.opened_by_name || cashier.full_name).slice(0, 20)),
        lr('Buka', fmtTime(shift.opened_at)),
        lr('Tutup', fmtTime(closedAt)),
        lr('Tanggal', shift.operational_date),
        '-'.repeat(W),
        'HARI INI (semua kas)',
        lr('TC', String(recap.dayCount)),
        lr('APC', num(recap.dayCount ? recap.daySales / recap.dayCount : 0)),
        lr('Penjualan hari ini', num(recap.daySales)),
        '-'.repeat(W),
        'KAS INI',
        lr('TC', String(recap.orderCount)),
        lr('APC', num(recap.orderCount ? recap.sales / recap.orderCount : 0)),
        lr('Total penjualan', num(recap.sales)),
        ...Object.entries(recap.byMethod).map(([m, v]) => lr(`  ${methodLabel(m)}`, num(v))),
        '-'.repeat(W),
        lr('Modal awal', num(Number(shift.opening_cash))),
        lr('Penjualan tunai', num(recap.cashSales)),
        lr('Pengeluaran', num(recap.expenses)),
        lr('Kas seharusnya', num(recap.expected)),
        lr('Uang di laci', num(counted)),
        lr('SELISIH', (diff > 0 ? '+' : '') + num(diff)),
        ...(closeNote.trim() ? ['Ket: ' + closeNote.trim()] : []),
        '-'.repeat(W),
        '', '', '',
      ];
      setClosedReport(lines.join('\n'));
      setShift(null);
      setClosing(false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menutup kas.');
    } finally {
      setBusy(false);
    }
  };

  const printReport = (text: string) => {
    if (/android/i.test(navigator.userAgent)) {
      const b64 = btoa(unescape(encodeURIComponent(text)));
      window.location.href = `intent:base64,${b64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
      return;
    }
    const w = window.open('', '_blank', 'width=320,height=600');
    if (!w) return;
    w.document.write(`<html><head><title>Rekap Kas</title><style>@page{size:58mm auto;margin:2mm}body{margin:0;font-family:monospace;font-size:11px;white-space:pre}</style></head><body>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const finishClosing = () => {
    setClosedReport(null);
    setCountedCash('');
    setCloseNote('');
    setRecap(null);
    logoutCashier();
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

          {/* 0. Rekap setelah tutup kas */}
          {closedReport && (
            <div className="bg-white p-6 rounded-3xl border border-emerald-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-xl font-black text-emerald-700">
                <CheckCircle2 className="w-6 h-6" /> Kas sudah ditutup
              </div>
              <pre className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-[11px] leading-snug font-mono overflow-x-auto">{closedReport}</pre>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => printReport(closedReport)}
                  className="py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-base font-black flex items-center justify-center gap-2"
                >
                  <Printer className="w-5 h-5" /> Cetak Rekap
                </button>
                <button type="button" onClick={finishClosing} className="py-4 bg-[#5252ea] hover:bg-[#4343d6] text-white rounded-2xl text-base font-black">
                  Selesai
                </button>
              </div>
            </div>
          )}

          {/* 1. Belum ada kasir yang masuk */}
          {!cashier && !closedReport && (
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
          {cashier && !shift && !closedReport && (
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
              {!closing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={loadRecap}
                  className="w-full py-3.5 bg-white border-2 border-slate-200 hover:border-red-300 text-slate-700 rounded-2xl text-sm font-black flex items-center justify-center gap-2"
                >
                  <LockKeyhole className="w-4 h-4" /> {busy ? 'Memuat rekap...' : 'Tutup Kas'}
                </button>
              )}

              {closing && recap && (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="text-lg font-black text-slate-900">Tutup Kas</div>
                  {recap.openBills > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-sm font-bold text-amber-800">
                      Masih ada {recap.openBills} bill belum dibayar. Selesaikan dulu di layar transaksi.
                    </div>
                  )}
                  <div className="text-sm space-y-1.5">
                    <div className="p-3 rounded-2xl bg-indigo-50 space-y-1 mb-2">
                      <div className="text-[11px] font-black text-[#5252ea] uppercase">Hari ini (semua kas)</div>
                      <div className="flex justify-between"><span className="font-bold text-slate-600">TC</span><b>{recap.dayCount}</b></div>
                      <div className="flex justify-between"><span className="font-bold text-slate-600">APC</span><b>{rupiah(recap.dayCount ? recap.daySales / recap.dayCount : 0)}</b></div>
                      <div className="flex justify-between"><span className="font-bold text-slate-600">Penjualan hari ini</span><b>{rupiah(recap.daySales)}</b></div>
                    </div>
                    <div className="text-[11px] font-black text-slate-400 uppercase">Kas ini</div>
                    <div className="flex justify-between"><span className="font-bold text-slate-500">TC</span><b>{recap.orderCount}</b></div>
                    <div className="flex justify-between"><span className="font-bold text-slate-500">APC</span><b>{rupiah(recap.orderCount ? recap.sales / recap.orderCount : 0)}</b></div>
                    <div className="flex justify-between"><span className="font-bold text-slate-500">Total penjualan</span><b>{rupiah(recap.sales)}</b></div>
                    {Object.entries(recap.byMethod).map(([m, v]) => (
                      <div key={m} className="flex justify-between pl-3"><span className="font-bold text-slate-400">{methodLabel(m)}</span><span className="font-bold">{rupiah(v)}</span></div>
                    ))}
                    <div className="flex justify-between pt-2 border-t border-slate-100"><span className="font-bold text-slate-500">Modal awal</span><b>{rupiah(shift.opening_cash)}</b></div>
                    <div className="flex justify-between"><span className="font-bold text-slate-500">+ Penjualan tunai</span><b>{rupiah(recap.cashSales)}</b></div>
                    {recap.expenses > 0 && (
                      <div className="flex justify-between"><span className="font-bold text-slate-500">− Pengeluaran</span><b>{rupiah(recap.expenses)}</b></div>
                    )}
                    <div className="flex justify-between text-base"><span className="font-black text-slate-700">Kas seharusnya</span><b className="text-slate-900">{rupiah(recap.expected)}</b></div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-400 uppercase">Uang di laci (hasil hitung)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-3 text-base font-black text-slate-400">Rp</span>
                      <input
                        inputMode="numeric"
                        value={countedCash === '' ? '' : Number(countedCash).toLocaleString('id-ID')}
                        onChange={(e) => setCountedCash(e.target.value.replace(/\D/g, ''))}
                        placeholder="0"
                        className="w-full pl-12 pr-4 py-3 bg-[#f6f8fc] border border-slate-200 rounded-2xl text-xl font-black focus:outline-none focus:border-[#5252ea]"
                      />
                    </div>
                  </div>

                  {countedCash !== '' && (
                    <div
                      className={`flex justify-between items-center p-3 rounded-2xl ${
                        Number(countedCash) - recap.expected === 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      <span className="text-sm font-black">Selisih</span>
                      <span className="text-xl font-black">
                        {Number(countedCash) - recap.expected > 0 ? '+' : ''}
                        {rupiah(Number(countedCash) - recap.expected)}
                      </span>
                    </div>
                  )}

                  {countedCash !== '' && Number(countedCash) - recap.expected !== 0 && (
                    <input
                      value={closeNote}
                      onChange={(e) => setCloseNote(e.target.value)}
                      placeholder="Keterangan selisih (wajib)"
                      className="w-full px-4 py-3 bg-[#f6f8fc] border border-slate-200 rounded-2xl text-sm font-bold focus:outline-none focus:border-[#5252ea]"
                    />
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => { setClosing(false); setErrorMsg(null); }}
                      className="py-3.5 rounded-2xl border border-slate-200 text-sm font-black text-slate-600"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={busy || recap.openBills > 0}
                      onClick={handleCloseCash}
                      className="py-3.5 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-sm font-black"
                    >
                      {busy ? 'Menyimpan...' : 'Tutup Kas Sekarang'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}