'use client';

// =====================================================================
// components/pos/BayarModal.tsx — Pembayaran bill + struk 58mm
// Metode bayar diambil dari pos_payment_methods (aktif: Cash, QRIS Mandiri).
// Cetak struk:
//   - Tablet Android + aplikasi RawBT  -> langsung ke printer thermal Bluetooth
//   - Selain itu                       -> dialog cetak browser (ukuran 58mm)
// =====================================================================

import React, { useEffect, useMemo, useState } from 'react';
import { posSupabase, type PosDevice } from '@/lib/posClient';
import { X, Banknote, QrCode, Printer, CheckCircle2, AlertCircle } from 'lucide-react';

type Method = { code: string; name: string; kind: string | null; sort_order: number };
type Item = { menu_name: string; qty: number; unit_price: number; line_total: number; notes: string | null };
type Order = { id: string; order_no: string; customer_name: string; order_type: string; grand_total: number; opened_at: string };

type Props = {
  order: Order;
  items: Item[];
  tableLabel: string;
  device: PosDevice;
  cashierName: string;
  onClose: () => void;
  onPaid: (orderId: string) => void;
};

const TZ = 'Asia/Makassar';
const rupiah = (n: number) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
const angka = (n: number) => Math.round(n || 0).toLocaleString('id-ID');

// ---------- struk teks 32 kolom (printer 58mm) ----------
const W = 32;
const center = (s: string) => {
  const t = s.slice(0, W);
  const pad = Math.max(0, Math.floor((W - t.length) / 2));
  return ' '.repeat(pad) + t;
};
const lr = (l: string, r: string) => {
  const space = W - l.length - r.length;
  return space >= 1 ? l + ' '.repeat(space) + r : l.slice(0, W - r.length - 1) + ' ' + r;
};
const line = '-'.repeat(W);

function buildReceipt(p: {
  outlet: string; orderNo: string; time: string; cashier: string; customer: string; place: string;
  items: Item[]; total: number; method: string; paid: number; change: number;
}) {
  const out: string[] = [];
  out.push(center('BAKSO IBU'));
  out.push(center(p.outlet));
  out.push(line);
  out.push(lr('No', p.orderNo));
  out.push(lr('Waktu', p.time));
  out.push(lr('Kasir', p.cashier.slice(0, 20)));
  out.push(lr('Customer', p.customer.slice(0, 20)));
  out.push(lr('', p.place));
  out.push(line);
  for (const i of p.items) {
    out.push(i.menu_name.slice(0, W));
    out.push(lr(`  ${i.qty} x ${angka(i.unit_price)}`, angka(i.line_total)));
    if (i.notes) out.push(`  (${i.notes})`.slice(0, W));
  }
  out.push(line);
  out.push(lr('TOTAL', angka(p.total)));
  out.push(lr(p.method, angka(p.paid)));
  if (p.change > 0) out.push(lr('Kembali', angka(p.change)));
  out.push(line);
  out.push(center('Terima kasih'));
  out.push(center('Selamat menikmati :)'));
  out.push('');
  out.push('');
  out.push('');
  return out.join('\n');
}

function printReceipt(text: string) {
  const isAndroid = /android/i.test(navigator.userAgent);
  if (isAndroid) {
    // Aplikasi RawBT (gratis di Play Store) meneruskan teks ke printer Bluetooth
    const b64 = btoa(unescape(encodeURIComponent(text)));
    window.location.href = `intent:base64,${b64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
    return;
  }
  const w = window.open('', '_blank', 'width=320,height=600');
  if (!w) return;
  w.document.write(
    `<html><head><title>Struk</title><style>@page{size:58mm auto;margin:2mm}body{margin:0;font-family:monospace;font-size:11px;white-space:pre}</style></head><body>${text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')}</body></html>`
  );
  w.document.close();
  w.focus();
  w.print();
}

export default function BayarModal({ order, items, tableLabel, device, cashierName, onClose, onPaid }: Props) {
  const total = Number(order.grand_total);
  const [methods, setMethods] = useState<Method[]>([]);
  const [method, setMethod] = useState<string>('CASH');
  const [received, setReceived] = useState<string>('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);

  useEffect(() => {
    posSupabase
      .from('pos_payment_methods')
      .select('code, name, kind, sort_order')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => {
        const list = (data as Method[]) ?? [];
        setMethods(list);
        if (list.length && !list.some((m) => m.code === 'CASH')) setMethod(list[0].code);
      });
  }, []);

  const isCash = method === 'CASH';
  const receivedNum = Number(received || 0);
  const change = isCash ? Math.max(0, receivedNum - total) : 0;

  // tombol uang cepat: uang pas + pembulatan ke atas
  const quickCash = useMemo(() => {
    const set = new Set<number>([total]);
    [5000, 10000, 20000, 50000, 100000].forEach((step) => set.add(Math.ceil(total / step) * step));
    return Array.from(set).filter((v) => v >= total).sort((a, b) => a - b).slice(0, 5);
  }, [total]);

  const methodName = methods.find((m) => m.code === method)?.name || method;

  const handlePay = async () => {
    if (isCash && receivedNum < total) return setErrorMsg('Uang diterima kurang dari total.');
    setBusy(true);
    setErrorMsg(null);
    try {
      const paidAt = new Date().toISOString();
      const { error: payErr } = await posSupabase.from('pos_payments').insert({
        order_id: order.id,
        method,
        amount: total,
        cash_received: isCash ? receivedNum : total,
        change_amount: change,
        reference: reference.trim() || null,
        paid_at: paidAt,
      });
      if (payErr) throw payErr;

      const { error: ordErr } = await posSupabase
        .from('pos_orders')
        .update({ status: 'PAID', paid_at: paidAt })
        .eq('id', order.id)
        .eq('status', 'OPEN');
      if (ordErr) throw ordErr;

      const time = new Intl.DateTimeFormat('id-ID', {
        timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date(paidAt));

      const text = buildReceipt({
        outlet: device.location_name,
        orderNo: order.order_no,
        time,
        cashier: cashierName,
        customer: order.customer_name,
        place: order.order_type === 'DINE_IN' ? `Meja ${tableLabel}` : 'Bungkus',
        items,
        total,
        method: methodName,
        paid: isCash ? receivedNum : total,
        change,
      });
      setReceipt(text);
      onPaid(order.id);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan pembayaran.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg p-6 space-y-5 relative max-h-[92vh] overflow-y-auto">
        {!busy && (
          <button type="button" onClick={onClose} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        )}

        {receipt ? (
          /* ---------- Sudah dibayar ---------- */
          <div className="space-y-4">
            <div className="flex items-center gap-3 text-emerald-700">
              <CheckCircle2 className="w-8 h-8" />
              <div>
                <div className="text-2xl font-black">Lunas</div>
                <div className="text-sm font-bold">
                  {order.customer_name} · {rupiah(total)}
                  {change > 0 && <> · Kembali <b>{rupiah(change)}</b></>}
                </div>
              </div>
            </div>
            <pre className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-[11px] leading-snug font-mono overflow-x-auto">{receipt}</pre>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => printReceipt(receipt)}
                className="py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-base font-black flex items-center justify-center gap-2"
              >
                <Printer className="w-5 h-5" /> Cetak Struk
              </button>
              <button type="button" onClick={onClose} className="py-4 bg-[#5252ea] hover:bg-[#4343d6] text-white rounded-2xl text-base font-black">
                Selesai
              </button>
            </div>
          </div>
        ) : (
          /* ---------- Form bayar ---------- */
          <>
            <div>
              <div className="text-sm font-bold text-slate-400">{order.customer_name} · {order.order_type === 'DINE_IN' ? `Meja ${tableLabel}` : 'Bungkus'}</div>
              <div className="text-4xl font-black text-slate-900">{rupiah(total)}</div>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-sm font-bold text-red-600">
                <AlertCircle className="w-4 h-4" /> {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {methods.map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => setMethod(m.code)}
                  className={`py-4 rounded-2xl border-2 text-base font-black flex items-center justify-center gap-2 ${
                    method === m.code ? 'border-[#5252ea] bg-indigo-50 text-[#5252ea]' : 'border-slate-100 text-slate-600'
                  }`}
                >
                  {m.code === 'CASH' ? <Banknote className="w-5 h-5" /> : <QrCode className="w-5 h-5" />}
                  {m.name}
                </button>
              ))}
            </div>

            {isCash ? (
              <div className="space-y-3">
                <label className="text-xs font-black text-slate-400 uppercase">Uang diterima</label>
                <div className="relative">
                  <span className="absolute left-4 top-3.5 text-lg font-black text-slate-400">Rp</span>
                  <input
                    inputMode="numeric"
                    value={received ? Number(received).toLocaleString('id-ID') : ''}
                    onChange={(e) => setReceived(e.target.value.replace(/\D/g, ''))}
                    placeholder="0"
                    className="w-full pl-12 pr-4 py-3 bg-[#f6f8fc] border border-slate-200 rounded-2xl text-2xl font-black focus:outline-none focus:border-[#5252ea]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {quickCash.map((v, idx) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setReceived(String(v))}
                      className="py-3 rounded-xl border border-slate-200 text-sm font-black text-slate-700 hover:border-[#5252ea]"
                    >
                      {idx === 0 ? 'Uang pas' : angka(v)}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between items-center p-4 rounded-2xl bg-slate-50">
                  <span className="text-sm font-black text-slate-500">Kembalian</span>
                  <span className={`text-2xl font-black ${receivedNum >= total ? 'text-emerald-700' : 'text-slate-300'}`}>{rupiah(change)}</span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-400 uppercase">No. referensi (opsional)</label>
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="4 digit terakhir / kode transaksi"
                  className="w-full px-4 py-3 bg-[#f6f8fc] border border-slate-200 rounded-2xl text-base font-bold focus:outline-none focus:border-[#5252ea]"
                />
                <p className="text-xs font-bold text-amber-700">Pastikan notifikasi QRIS sudah masuk sebelum menekan Bayar.</p>
              </div>
            )}

            <button
              type="button"
              disabled={busy || (isCash && receivedNum < total)}
              onClick={handlePay}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-2xl text-lg font-black"
            >
              {busy ? 'Menyimpan...' : `Bayar ${rupiah(total)}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}