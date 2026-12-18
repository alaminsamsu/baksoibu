'use client';

// =====================================================================
// components/pos/VoidModal.tsx — Ajukan void item / batalkan bill
// Kasir memilih jumlah & alasan, Leader menyetujui dengan ID + PIN-nya.
// =====================================================================

import React, { useEffect, useState } from 'react';
import { posSupabase } from '@/lib/posClient';
import { X, AlertCircle, ShieldCheck, Minus, Plus } from 'lucide-react';

type Reason = { id: string; text: string };

type Props = {
  orderId: string;
  item: { id: string; menu_name: string; qty: number; unit_price: number } | null; // null = batalkan seluruh bill
  billLabel: string;
  requestedBy: string;
  onClose: () => void;
  onDone: (result: { order_status: string; total: number }) => void;
};

const rupiah = (n: number) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');

export default function VoidModal({ orderId, item, billLabel, requestedBy, onClose, onDone }: Props) {
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState(item ? Number(item.qty) : 0);
  const [leaderId, setLeaderId] = useState('');
  const [leaderPin, setLeaderPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    posSupabase
      .from('pos_void_reasons')
      .select('id, text')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => setReasons((data as Reason[]) ?? []));
  }, []);

  const submit = async () => {
    if (!reason) return setErrorMsg('Pilih alasan.');
    if (!leaderId.trim() || !leaderPin.trim()) return setErrorMsg('Leader harus mengisi ID dan PIN.');
    setBusy(true);
    setErrorMsg(null);
    try {
      const { data } = await posSupabase.auth.getSession();
      const res = await fetch('/api/pos/void', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({
          leader_username: leaderId.trim().toLowerCase(),
          leader_pin: leaderPin.trim(),
          order_id: orderId,
          order_item_id: item?.id ?? null,
          qty: item ? qty : undefined,
          reason,
          requested_by: requestedBy,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memproses void.');
      onDone({ order_status: json.order_status, total: Number(json.total) });
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses void.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg p-6 space-y-4 relative max-h-[92vh] overflow-y-auto">
        {!busy && (
          <button type="button" onClick={onClose} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        )}

        <div>
          <div className="text-2xl font-black text-red-600">{item ? 'Void Item' : 'Batalkan Bill'}</div>
          <div className="text-sm font-bold text-slate-500">
            {item ? `${item.menu_name} · ${billLabel}` : billLabel}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-sm font-bold text-red-600">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          </div>
        )}

        {item && (
          <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
            <span className="text-sm font-black text-slate-600">Jumlah di-void</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center text-lg font-black">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(Number(item.qty), q + 1))} className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold text-slate-500 w-24 text-right">{rupiah(qty * Number(item.unit_price))}</span>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs font-black text-slate-400 uppercase">Alasan</div>
          <div className="grid grid-cols-1 gap-2">
            {reasons.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setReason(r.text)}
                className={`py-3 px-4 rounded-2xl border-2 text-left text-sm font-black ${
                  reason === r.text ? 'border-red-500 bg-red-50 text-red-700' : 'border-slate-100 text-slate-600'
                }`}
              >
                {r.text}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="flex items-center gap-2 text-sm font-black text-amber-800">
            <ShieldCheck className="w-4 h-4" /> Persetujuan Leader
          </div>
          <input
            value={leaderId}
            onChange={(e) => setLeaderId(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="ID Akun Leader"
            className="w-full px-4 py-3 bg-white border border-amber-200 rounded-xl text-sm font-bold focus:outline-none focus:border-amber-500"
          />
          <input
            value={leaderPin}
            onChange={(e) => setLeaderPin(e.target.value)}
            type="password"
            inputMode="numeric"
            placeholder="PIN Leader"
            className="w-full px-4 py-3 bg-white border border-amber-200 rounded-xl text-sm font-bold focus:outline-none focus:border-amber-500"
          />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={submit}
          className="w-full py-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-2xl text-base font-black"
        >
          {busy ? 'Memproses...' : item ? 'Setujui Void' : 'Setujui Pembatalan Bill'}
        </button>
      </div>
    </div>
  );
}