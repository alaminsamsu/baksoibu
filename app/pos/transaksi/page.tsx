'use client';

// =====================================================================
// app/pos/transaksi/page.tsx — Layar Transaksi POS (bill terbuka)
// Kiri  : daftar bill terbuka (nama customer + meja) + Transaksi Baru
// Kanan : menu per kategori + keranjang pesanan + catatan cepat + Bayar
// Pesanan baru disimpan dengan "Simpan Pesanan". Item yang sudah tersimpan
// hanya bisa dibatalkan lewat VOID (persetujuan Leader, langkah berikutnya).
// =====================================================================

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, getPosDevice, type PosDevice } from '@/lib/posClient';
import BayarModal from '@/components/pos/BayarModal';
import VoidModal from '@/components/pos/VoidModal';
import {
  ArrowLeft, Plus, Minus, Trash2, Save, Wallet, AlertCircle, X, Utensils, ShoppingBag, StickyNote, RefreshCw,
} from 'lucide-react';

const CASHIER_KEY = 'baksoibu_pos_cashier';
const TZ = 'Asia/Makassar';

type Cashier = { id: string; username: string; full_name: string; role: string };
type Category = { id: string; name: string; sort_order: number };
type Menu = { id: string; category_id: string; name: string; base_price: number; sort_order: number };
type Table = { id: string; label: string; area: string | null; sort_order: number };
type QuickNote = { id: string; text: string; group_name: string | null; sort_order: number };
type Order = {
  id: string;
  order_no: string;
  customer_name: string;
  table_id: string | null;
  order_type: 'DINE_IN' | 'TAKE_AWAY';
  status: string;
  subtotal: number;
  grand_total: number;
  opened_at: string;
};
type SavedItem = { id: string; menu_id: string; menu_name: string; qty: number; unit_price: number; notes: string | null; line_total: number };
type DraftItem = { key: string; menu_id: string; menu_name: string; qty: number; unit_price: number; notes: string };

const rupiah = (n: number) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const todayWita = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export default function PosTransaksiPage() {
  const router = useRouter();
  const [device, setDevice] = useState<PosDevice | null>(null);
  const [cashier, setCashier] = useState<Cashier | null>(null);
  const [shiftId, setShiftId] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [notes, setNotes] = useState<QuickNote[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  const [activeCat, setActiveCat] = useState<string>('');
  const [current, setCurrent] = useState<Order | null>(null);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [noteFor, setNoteFor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // modal transaksi baru
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'DINE_IN' | 'TAKE_AWAY'>('DINE_IN');
  const [newTable, setNewTable] = useState<string>('');

  // modal bayar
  const [showPay, setShowPay] = useState(false);
  // modal void: item tertentu, atau 'BILL' untuk batalkan seluruh bill
  const [voidTarget, setVoidTarget] = useState<SavedItem | 'BILL' | null>(null);

  // ---------- muat data ----------
  const loadOrders = useCallback(async (dev: PosDevice) => {
    const { data, error } = await posSupabase
      .from('pos_orders')
      .select('id, order_no, customer_name, table_id, order_type, status, subtotal, grand_total, opened_at')
      .eq('location_id', dev.location_id)
      .eq('status', 'OPEN')
      .order('opened_at');
    if (error) throw error;
    setOrders((data as Order[]) ?? []);
  }, []);

  useEffect(() => {
    const dev = getPosDevice();
    let cas: Cashier | null = null;
    try {
      cas = JSON.parse(localStorage.getItem(CASHIER_KEY) || 'null');
    } catch {
      cas = null;
    }
    posSupabase.auth.getSession().then(async ({ data }) => {
      if (!dev || !data.session) return router.replace('/pos/setup');
      if (!cas) return router.replace('/pos/kasir');

      const { data: sh } = await posSupabase
        .from('pos_shifts')
        .select('id, opened_by')
        .eq('location_id', dev.location_id)
        .eq('status', 'OPEN')
        .maybeSingle();
      if (!sh || sh.opened_by !== cas.id) return router.replace('/pos/kasir');

      setDevice(dev);
      setCashier(cas);
      setShiftId(sh.id);

      try {
        const [catRes, menuRes, tableRes, noteRes] = await Promise.all([
          posSupabase.from('pos_menu_categories').select('id, name, sort_order').eq('is_active', true).order('sort_order'),
          posSupabase.from('pos_menus').select('id, category_id, name, base_price, sort_order').eq('is_active', true).order('sort_order'),
          posSupabase.from('pos_tables').select('id, label, area, sort_order').eq('location_id', dev.location_id).eq('is_active', true).order('sort_order'),
          posSupabase.from('pos_quick_notes').select('id, text, group_name, sort_order').eq('is_active', true).order('sort_order'),
        ]);
        setCategories((catRes.data as Category[]) ?? []);
        setMenus((menuRes.data as Menu[]) ?? []);
        setTables((tableRes.data as Table[]) ?? []);
        setNotes((noteRes.data as QuickNote[]) ?? []);
        if (catRes.data?.length) setActiveCat(catRes.data[0].id);
        await loadOrders(dev);
      } catch (e) {
        console.error(e);
        setErrorMsg('Gagal memuat data. Periksa internet lalu muat ulang.');
      }
      setLoading(false);
    });
  }, [router, loadOrders]);

  const tableLabel = (id: string | null) => tables.find((t) => t.id === id)?.label ?? '';
  const occupiedTables = useMemo(() => new Set(orders.filter((o) => o.table_id).map((o) => o.table_id as string)), [orders]);

  // ---------- buka bill ----------
  const openOrder = async (o: Order) => {
    if (draft.length && !confirm('Ada pesanan yang belum disimpan. Tinggalkan?')) return;
    setCurrent(o);
    setDraft([]);
    setNoteFor(null);
    setErrorMsg(null);
    const { data, error } = await posSupabase
      .from('pos_order_items')
      .select('id, menu_id, menu_name, qty, unit_price, notes, line_total')
      .eq('order_id', o.id)
      .eq('status', 'ACTIVE')
      .order('created_at');
    if (error) setErrorMsg('Gagal memuat isi pesanan.');
    setSavedItems((data as SavedItem[]) ?? []);
  };

  // ---------- transaksi baru ----------
  const createOrder = async () => {
    if (!device || !cashier || !shiftId) return;
    if (!newName.trim()) return setErrorMsg('Isi nama customer.');
    if (newType === 'DINE_IN' && !newTable) return setErrorMsg('Pilih meja.');
    setBusy(true);
    setErrorMsg(null);
    try {
      const prefix = (device.code.split('-')[0] || 'POS').toUpperCase();
      const today = todayWita();
      const ymd = today.slice(2).replace(/-/g, '');
      const { count } = await posSupabase
        .from('pos_orders')
        .select('id', { count: 'exact', head: true })
        .eq('location_id', device.location_id)
        .eq('operational_date', today);

      let seq = (count ?? 0) + 1;
      let created: Order | null = null;
      for (let attempt = 0; attempt < 5 && !created; attempt++) {
        const orderNo = `${prefix}-${ymd}-${String(seq).padStart(4, '0')}`;
        const { data, error } = await posSupabase
          .from('pos_orders')
          .insert({
            order_no: orderNo,
            location_id: device.location_id,
            shift_id: shiftId,
            device_id: device.id,
            customer_name: newName.trim(),
            table_id: newType === 'DINE_IN' ? newTable : null,
            order_type: newType,
            status: 'OPEN',
            subtotal: 0,
            grand_total: 0,
            operational_date: today,
            opened_by: cashier.id,
            opened_at: new Date().toISOString(),
            is_pilot: true,
          })
          .select('id, order_no, customer_name, table_id, order_type, status, subtotal, grand_total, opened_at')
          .single();
        if (error) {
          if (error.code === '23505') {
            seq += 1;
            continue;
          }
          throw error;
        }
        created = data as Order;
      }
      if (!created) throw new Error('Gagal membuat nomor bill. Coba lagi.');

      setOrders((prev) => [...prev, created as Order]);
      setShowNew(false);
      setNewName('');
      setNewTable('');
      setNewType('DINE_IN');
      setCurrent(created);
      setSavedItems([]);
      setDraft([]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuat transaksi.');
    } finally {
      setBusy(false);
    }
  };

  // ---------- keranjang ----------
  const addMenu = (m: Menu) => {
    if (!current) return setErrorMsg('Pilih bill atau buat Transaksi Baru dulu.');
    setErrorMsg(null);
    setDraft((prev) => {
      const same = prev.find((d) => d.menu_id === m.id && !d.notes);
      if (same) return prev.map((d) => (d.key === same.key ? { ...d, qty: d.qty + 1 } : d));
      return [...prev, { key: `${m.id}-${Date.now()}`, menu_id: m.id, menu_name: m.name, qty: 1, unit_price: Number(m.base_price), notes: '' }];
    });
  };

  const changeQty = (key: string, delta: number) =>
    setDraft((prev) => prev.map((d) => (d.key === key ? { ...d, qty: d.qty + delta } : d)).filter((d) => d.qty > 0));

  const toggleNote = (key: string, text: string) =>
    setDraft((prev) =>
      prev.map((d) => {
        if (d.key !== key) return d;
        const parts = d.notes ? d.notes.split(', ').filter(Boolean) : [];
        const next = parts.includes(text) ? parts.filter((p) => p !== text) : [...parts, text];
        return { ...d, notes: next.join(', ') };
      })
    );

  const setFreeNote = (key: string, text: string) =>
    setDraft((prev) => prev.map((d) => (d.key === key ? { ...d, notes: text } : d)));

  const savedTotal = savedItems.reduce((s, i) => s + Number(i.line_total), 0);
  const draftTotal = draft.reduce((s, d) => s + d.qty * d.unit_price, 0);

  // ---------- simpan pesanan ----------
  const saveDraft = async () => {
    if (!current || !draft.length) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const now = new Date().toISOString();
      const rows = draft.map((d) => ({
        order_id: current.id,
        menu_id: d.menu_id,
        menu_name: d.menu_name,
        qty: d.qty,
        unit_price: d.unit_price,
        notes: d.notes || null,
        line_total: d.qty * d.unit_price,
        status: 'ACTIVE',
        created_at: now,
      }));
      const { data: inserted, error } = await posSupabase
        .from('pos_order_items')
        .insert(rows)
        .select('id, menu_id, menu_name, qty, unit_price, notes, line_total');
      if (error) throw error;

      const newItems = [...savedItems, ...((inserted as SavedItem[]) ?? [])];
      const total = newItems.reduce((s, i) => s + Number(i.line_total), 0);
      const { error: upErr } = await posSupabase
        .from('pos_orders')
        .update({ subtotal: total, grand_total: total })
        .eq('id', current.id);
      if (upErr) throw upErr;

      setSavedItems(newItems);
      setDraft([]);
      setNoteFor(null);
      const updated = { ...current, subtotal: total, grand_total: total };
      setCurrent(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan pesanan.');
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    if (!device) return;
    try {
      await loadOrders(device);
      if (current) {
        const still = orders.find((o) => o.id === current.id);
        if (still) await openOrder(still);
      }
    } catch {
      setErrorMsg('Gagal memuat ulang. Periksa internet.');
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm font-bold text-slate-400">Memuat menu...</div>;
  }

  const visibleMenus = menus.filter((m) => m.category_id === activeCat);
  const noteGroups = Array.from(new Set(notes.map((n) => n.group_name || 'Catatan')));

  return (
    <div className="h-screen bg-[#f8f9fd] font-sans text-slate-800 flex flex-col overflow-hidden">
      {/* Bar atas */}
      <header className="bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => {
            if (draft.length && !confirm('Ada pesanan yang belum disimpan. Tinggalkan?')) return;
            router.push('/pos/kasir');
          }}
          className="flex items-center gap-2 text-sm font-black text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-5 h-5" /> Kas
        </button>
        <div className="text-sm font-black text-slate-900">
          {device?.location_name} · Kasir: {cashier?.full_name}
        </div>
        <button type="button" onClick={refresh} className="flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-slate-900">
          <RefreshCw className="w-4 h-4" /> Muat Ulang
        </button>
      </header>

      {errorMsg && (
        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-sm font-bold text-red-600 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          <button type="button" onClick={() => setErrorMsg(null)} className="ml-auto"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Kolom 1: bill terbuka */}
        <aside className="w-64 shrink-0 bg-white border-r border-slate-100 flex flex-col min-h-0">
          <div className="p-3">
            <button
              type="button"
              onClick={() => { setShowNew(true); setErrorMsg(null); }}
              className="w-full py-3 bg-[#5252ea] hover:bg-[#4343d6] text-white rounded-2xl text-sm font-black flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" /> Transaksi Baru
            </button>
          </div>
          <div className="px-3 pb-2 text-[11px] font-black text-slate-400 uppercase">Bill terbuka ({orders.length})</div>
          <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2">
            {orders.length === 0 && <div className="text-xs font-bold text-slate-300 text-center py-6">Belum ada bill</div>}
            {orders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => openOrder(o)}
                className={`w-full text-left p-3 rounded-2xl border-2 transition-all ${
                  current?.id === o.id ? 'border-[#5252ea] bg-indigo-50' : 'border-slate-100 hover:border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-slate-900 truncate">{o.customer_name}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${o.order_type === 'DINE_IN' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                    {o.order_type === 'DINE_IN' ? `Meja ${tableLabel(o.table_id)}` : 'Bungkus'}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1 text-[11px] font-bold text-slate-400">
                  <span>{fmtTime(o.opened_at)}</span>
                  <span className="text-slate-700">{rupiah(o.grand_total)}</span>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Kolom 2: menu */}
        <section className="flex-1 flex flex-col min-h-0">
          <div className="flex gap-2 p-3 overflow-x-auto shrink-0">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.id)}
                className={`px-4 py-2.5 rounded-2xl text-sm font-black whitespace-nowrap ${
                  activeCat === c.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto px-3 pb-3">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleMenus.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addMenu(m)}
                  className="bg-white rounded-2xl border border-slate-100 p-4 text-left hover:border-[#5252ea] active:scale-[0.98] transition-all min-h-[88px]"
                >
                  <div className="text-sm font-black text-slate-900 leading-snug">{m.name}</div>
                  <div className="text-xs font-bold text-[#5252ea] mt-1">{rupiah(m.base_price)}</div>
                </button>
              ))}
              {visibleMenus.length === 0 && <div className="col-span-full text-center text-xs font-bold text-slate-300 py-10">Tidak ada menu</div>}
            </div>
          </div>
        </section>

        {/* Kolom 3: keranjang */}
        <aside className="w-80 shrink-0 bg-white border-l border-slate-100 flex flex-col min-h-0">
          {!current ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-300">
              <ShoppingBag className="w-10 h-10 mb-2" />
              <div className="text-sm font-black">Pilih bill di kiri</div>
              <div className="text-xs font-bold">atau buat Transaksi Baru</div>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-100 shrink-0">
                <div className="text-lg font-black text-slate-900">{current.customer_name}</div>
                <div className="text-xs font-bold text-slate-400 flex items-center gap-1">
                  {current.order_type === 'DINE_IN' ? <Utensils className="w-3.5 h-3.5" /> : <ShoppingBag className="w-3.5 h-3.5" />}
                  {current.order_type === 'DINE_IN' ? `Meja ${tableLabel(current.table_id)}` : 'Bungkus'} · {current.order_no}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (draft.length && !confirm('Pesanan yang belum disimpan akan dibuang. Lanjut?')) return;
                    setDraft([]);
                    setVoidTarget('BILL');
                  }}
                  className="mt-2 text-[11px] font-black text-red-500 hover:text-red-700"
                >
                  Batalkan bill
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {savedItems.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-black text-slate-400 uppercase">Sudah dipesan</div>
                    {savedItems.map((i) => (
                      <div key={i.id} className="flex justify-between items-start gap-2 text-sm">
                        <div className="flex-1">
                          <span className="font-black text-slate-700">{i.qty}× </span>
                          <span className="font-bold text-slate-700">{i.menu_name}</span>
                          {i.notes && <div className="text-[11px] font-bold text-slate-400">{i.notes}</div>}
                        </div>
                        <span className="font-bold text-slate-500">{rupiah(i.line_total)}</span>
                        <button
                          type="button"
                          onClick={() => setVoidTarget(i)}
                          className="px-2 py-1 rounded-lg text-[10px] font-black text-red-500 border border-red-200 hover:bg-red-50"
                        >
                          VOID
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {draft.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-black text-[#5252ea] uppercase">Pesanan baru (belum disimpan)</div>
                    {draft.map((d) => (
                      <div key={d.key} className="p-3 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-2">
                        <div className="flex justify-between items-start gap-2">
                          <span className="text-sm font-black text-slate-900">{d.menu_name}</span>
                          <span className="text-sm font-bold text-slate-700">{rupiah(d.qty * d.unit_price)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => changeQty(d.key, -1)} className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                            {d.qty === 1 ? <Trash2 className="w-4 h-4 text-red-500" /> : <Minus className="w-4 h-4" />}
                          </button>
                          <span className="w-8 text-center text-base font-black">{d.qty}</span>
                          <button type="button" onClick={() => changeQty(d.key, 1)} className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteFor(noteFor === d.key ? null : d.key)}
                            className={`ml-auto px-3 h-9 rounded-xl text-xs font-black flex items-center gap-1 ${d.notes ? 'bg-amber-100 text-amber-800' : 'bg-white border border-slate-200 text-slate-500'}`}
                          >
                            <StickyNote className="w-3.5 h-3.5" /> Catatan
                          </button>
                        </div>
                        {d.notes && <div className="text-[11px] font-bold text-amber-700">{d.notes}</div>}
                        {noteFor === d.key && (
                          <div className="space-y-2 pt-1">
                            {noteGroups.map((g) => (
                              <div key={g}>
                                <div className="text-[10px] font-black text-slate-400 uppercase mb-1">{g}</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {notes.filter((n) => (n.group_name || 'Catatan') === g).map((n) => {
                                    const on = d.notes.split(', ').includes(n.text);
                                    return (
                                      <button
                                        key={n.id}
                                        type="button"
                                        onClick={() => toggleNote(d.key, n.text)}
                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${on ? 'bg-amber-500 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}
                                      >
                                        {n.text}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                            <input
                              value={d.notes}
                              onChange={(e) => setFreeNote(d.key, e.target.value)}
                              placeholder="Catatan lain..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-[#5252ea]"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {savedItems.length === 0 && draft.length === 0 && (
                  <div className="text-center text-xs font-bold text-slate-300 py-8">Tap menu untuk menambah pesanan</div>
                )}
              </div>

              <div className="p-4 border-t border-slate-100 space-y-3 shrink-0">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-black text-slate-500">Total</span>
                  <span className="text-2xl font-black text-slate-900">{rupiah(savedTotal + draftTotal)}</span>
                </div>
                {draft.length > 0 ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={saveDraft}
                    className="w-full py-4 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white rounded-2xl text-base font-black flex items-center justify-center gap-2"
                  >
                    <Save className="w-5 h-5" /> {busy ? 'Menyimpan...' : 'Simpan Pesanan'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savedItems.length === 0}
                    onClick={() => setShowPay(true)}
                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-2xl text-base font-black flex items-center justify-center gap-2"
                  >
                    <Wallet className="w-5 h-5" /> Bayar
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Modal Bayar */}
      {showPay && current && device && cashier && (
        <BayarModal
          order={current}
          items={savedItems}
          tableLabel={tableLabel(current.table_id)}
          device={device}
          cashierName={cashier.full_name}
          onPaid={(id) => setOrders((prev) => prev.filter((o) => o.id !== id))}
          onClose={() => {
            setShowPay(false);
            if (current && !orders.some((o) => o.id === current.id)) {
              setCurrent(null);
              setSavedItems([]);
            }
          }}
        />
      )}

      {/* Modal Void */}
      {voidTarget && current && cashier && (
        <VoidModal
          orderId={current.id}
          item={voidTarget === 'BILL' ? null : voidTarget}
          billLabel={`${current.customer_name} · ${current.order_no}`}
          requestedBy={cashier.id}
          onClose={() => setVoidTarget(null)}
          onDone={async ({ order_status, total }) => {
            setVoidTarget(null);
            if (order_status === 'VOID') {
              setOrders((prev) => prev.filter((o) => o.id !== current.id));
              setCurrent(null);
              setSavedItems([]);
              setDraft([]);
              return;
            }
            const updated = { ...current, subtotal: total, grand_total: total };
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            await openOrder(updated);
          }}
        />
      )}

      {/* Modal Transaksi Baru */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-xl p-6 space-y-5 relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => setShowNew(false)} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
            <div className="text-2xl font-black text-slate-900">Transaksi Baru</div>

            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-400 uppercase">Nama customer</label>
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="misal: Pak Budi"
                className="w-full px-4 py-3.5 rounded-2xl bg-[#f6f8fc] border border-slate-200 text-lg font-black focus:outline-none focus:border-[#5252ea]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['DINE_IN', 'TAKE_AWAY'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewType(t)}
                  className={`py-3.5 rounded-2xl border-2 text-base font-black flex items-center justify-center gap-2 ${
                    newType === t ? 'border-[#5252ea] bg-indigo-50 text-[#5252ea]' : 'border-slate-100 text-slate-600'
                  }`}
                >
                  {t === 'DINE_IN' ? <Utensils className="w-5 h-5" /> : <ShoppingBag className="w-5 h-5" />}
                  {t === 'DINE_IN' ? 'Makan di tempat' : 'Bungkus'}
                </button>
              ))}
            </div>

            {newType === 'DINE_IN' && (
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-400 uppercase">Pilih meja</label>
                <div className="grid grid-cols-5 gap-2">
                  {tables.map((t) => {
                    const busyTable = occupiedTables.has(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setNewTable(t.id)}
                        className={`py-4 rounded-2xl border-2 text-lg font-black ${
                          newTable === t.id
                            ? 'border-[#5252ea] bg-[#5252ea] text-white'
                            : busyTable
                            ? 'border-amber-200 bg-amber-50 text-amber-700'
                            : 'border-slate-100 text-slate-700'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] font-bold text-slate-400">Kuning = meja sedang terisi (boleh digabung).</div>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={createOrder}
              className="w-full py-4 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white rounded-2xl text-lg font-black"
            >
              {busy ? 'Membuat...' : 'Buat Bill'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}