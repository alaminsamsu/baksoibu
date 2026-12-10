'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { Store, CheckCircle2, AlertCircle, Save, RefreshCw, ArrowLeft, CheckSquare, Search, Calendar } from 'lucide-react';

interface Props {
  user?: any;
  onBack?: () => void;
  locationId?: string;
  staffName?: string;
}

interface ClosingItem {
  item_id: string;
  item_name: string;
  category: string;
  unit: string;
  stok_awal: number;
  stok_masuk: number;
  sisa_fisik: number | string;
  waste: number | string;
}

const CATEGORY_ORDER = [
  'Bahan Utama & Dapur',
  'Kondimen & Pelengkap',
  'Minuman & Es',
  'Kemasan & Operasional'
];

export default function DailyClosingForm({ user, onBack, locationId: propLocId, staffName: propStaff }: Props) {
  const effectiveLocationId = propLocId || user?.location_id || user?.id || '';
  const effectiveStaffName = propStaff || user?.active_staff_name || user?.username || 'Kru Outlet';

  const round1Dec = (num: number) => Math.round((Number(num) || 0) * 10) / 10;

  const getEffectiveClosingDate = () => {
    const now = new Date();
    const witaHour = parseInt(
      new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', hour: 'numeric', hour12: false }).format(now)
    );
    const d = new Date();
    if (witaHour < 6) {
      d.setDate(d.getDate() - 1);
    }
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(d);
  };

  const [closingDate, setClosingDate] = useState<string>(getEffectiveClosingDate());
  const [items, setItems] = useState<ClosingItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const cleanName = (name?: string) => {
    return (name || '').trim().toUpperCase().replace(/\s+/g, ' ');
  };

  const normalizeUnit = (itemName: string, rawUnit?: string) => {
    const lower = (itemName || '').toLowerCase();
    if (lower.includes('bihun') || lower.includes('kwetiau') || lower.includes('kwetiaw')) return 'kg';
    if (lower.includes('kecap nasional')) return 'Liter';
    if (lower.includes('air mineral') || lower.includes('air botol')) return 'Pcs';
    if (lower.includes('bumbu kuah')) return 'Bungkus';
    return rawUnit || 'Pcs';
  };

  const normalizeCategory = (rawCat?: string, itemName?: string) => {
    const cat = (rawCat || '').trim();
    const name = cleanName(itemName);

    if (
      cat === 'Bahan Utama & Dapur' ||
      cat === 'Bahan Dapur & Bumbu' ||
      cat === 'Sayur, Mie & Pelengkap' ||
      cat === 'Bakso & Olahan Frozen' ||
      name.includes('AYAM') || name.includes('BUMBU') || name.includes('MASAKO') ||
      name.includes('GARAM') || name.includes('LADAKU') || name.includes('VITSIN') ||
      name.includes('MSG') || name.includes('MINYAK') || name.includes('TELUR') ||
      name.includes('BAKSO') || name.includes('BIHUN') || name.includes('BAWANG') ||
      name.includes('BURAS') || name.includes('CUKA') || name.includes('TAHU') ||
      name.includes('DAUN') || name.includes('JERUK') || name.includes('KOL') ||
      name.includes('KACANG') || name.includes('KERUPUK')
    ) {
      return 'Bahan Utama & Dapur';
    }

    if (cat === 'Kondimen & Pelengkap' || name.includes('KECAP') || name.includes('SAOS') || name.includes('SAUS') || name.includes('SAMBAL')) {
      return 'Kondimen & Pelengkap';
    }

    if (cat === 'Minuman & Es' || name.includes('TEH') || name.includes('AIR MINERAL') || name.includes('SIRUP')) {
      return 'Minuman & Es';
    }

    if (
      cat === 'Kemasan & Operasional' ||
      name.includes('SEDOTAN') || name.includes('PIPET') || name.includes('TISU') ||
      name.includes('TISSUE') || name.includes('PLASTIK') || name.includes('CUP') ||
      name.includes('KERTAS') || name.includes('TALI')
    ) {
      return 'Kemasan & Operasional';
    }

    return 'Bahan Utama & Dapur';
  };

  const loadData = async () => {
    if (!effectiveLocationId) return;
    setLoading(true);
    setMsg(null);
    try {
      const activeDate = closingDate;
      const curDateObj = new Date(activeDate + 'T00:00:00');
      const prevDateObj = new Date(curDateObj);
      prevDateObj.setDate(prevDateObj.getDate() - 1);
      const yesterdayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(prevDateObj);

      const { data: masterItems, error: itemErr } = await supabase
        .from('items')
        .select('id, name, category, uom')
        .order('name');
      if (itemErr) throw itemErr;

      // Ambil header closing kemarin & hari ini
      const { data: headers } = await supabase
        .from('daily_closings')
        .select('id, closing_date')
        .eq('location_id', effectiveLocationId)
        .in('closing_date', [yesterdayStr, activeDate]);

      const yesterdayHeaderIds = (headers || []).filter((h) => h.closing_date === yesterdayStr).map((h) => h.id);
      const todayHeaderIds = (headers || []).filter((h) => h.closing_date === activeDate).map((h) => h.id);

      let yesterdayItems: any[] = [];
      if (yesterdayHeaderIds.length > 0) {
        const { data } = await supabase
          .from('daily_closing_items')
          .select('*')
          .in('closing_id', yesterdayHeaderIds);
        yesterdayItems = data || [];
      }

      let todayItems: any[] = [];
      if (todayHeaderIds.length > 0) {
        const { data } = await supabase
          .from('daily_closing_items')
          .select('*')
          .in('closing_id', todayHeaderIds);
        todayItems = data || [];
      }

      const { data: moveData } = await supabase
        .from('stock_movements')
        .select('item_name, quantity, created_at, movement_type')
        .eq('location_id', effectiveLocationId)
        .limit(3000);

      const dateMoves = (moveData || []).filter((m) => {
        if (!m.created_at) return false;
        const isMasuk = m.movement_type === 'MASUK' || m.movement_type === 'IN';
        if (!isMasuk) return false;
        const dStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date(m.created_at));
        return dStr === activeDate;
      });

      const rows: ClosingItem[] = (masterItems || []).map((m) => {
        const clean = cleanName(m.name);
        const normalizedCat = normalizeCategory(m.category, m.name);
        const unit = normalizeUnit(m.name, m.uom);

        const prev = yesterdayItems.find((y) => y.item_id === m.id);
        const inc = dateMoves
          .filter((i) => cleanName(i.item_name) === clean)
          .reduce((sum, curr) => sum + Number(curr.quantity || 0), 0);
        const saved = todayItems.find((t) => t.item_id === m.id);

        const prevClosingQty = prev ? Number(prev.closing_qty ?? prev.remaining_stock ?? 0) : 0;
        const savedClosingQty = saved ? Number(saved.closing_qty ?? saved.remaining_stock ?? 0) : 0;

        return {
          item_id: m.id,
          item_name: clean,
          category: normalizedCat,
          unit,
          stok_awal: round1Dec(prevClosingQty),
          stok_masuk: round1Dec(inc),
          sisa_fisik: saved !== undefined ? round1Dec(savedClosingQty).toString() : '0',
          waste: saved !== undefined ? round1Dec(Number(saved.waste_qty || 0)).toString() : '0',
        };
      });

      setItems(rows);
    } catch (err: any) {
      console.error('Error load closing:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [effectiveLocationId, closingDate]);

  const handleInputChange = (itemName: string, field: 'sisa_fisik' | 'waste', val: string) => {
    if (val !== '' && Number(val) < 0) return;
    setItems((prev) =>
      prev.map((item) => (item.item_name === itemName ? { ...item, [field]: val } : item))
    );
  };

  const handleFocus = (itemName: string, field: 'sisa_fisik' | 'waste') => {
    setItems((prev) =>
      prev.map((item) => (item.item_name === itemName && item[field] === '0' ? { ...item, [field]: '' } : item))
    );
  };

  const handleBlur = (itemName: string, field: 'sisa_fisik' | 'waste') => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.item_name === itemName) {
          if (item[field] === '') return { ...item, [field]: '0' };
          const numVal = parseFloat(String(item[field]));
          if (!isNaN(numVal)) return { ...item, [field]: round1Dec(numVal).toString() };
        }
        return item;
      })
    );
  };

  const handleSetCurrentTabZero = () => {
    const targetNames = new Set(filteredItems.map((i) => i.item_name));
    setItems((prev) =>
      prev.map((item) => (targetNames.has(item.item_name) ? { ...item, sisa_fisik: '0', waste: '0' } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const activeDate = closingDate;
      const targetItemsToSave = selectedCategory === 'Semua' ? items : filteredItems;
      const nowIso = new Date().toISOString();

      // 1. Cari atau buat 1 header sesi closing di daily_closings
      const { data: existingHeaders, error: fetchHeaderErr } = await supabase
        .from('daily_closings')
        .select('id')
        .eq('location_id', effectiveLocationId)
        .eq('closing_date', activeDate)
        .limit(1);

      if (fetchHeaderErr) throw fetchHeaderErr;

      let closingId = existingHeaders?.[0]?.id;

      if (!closingId) {
        const { data: insertedHeader, error: insertHeaderErr } = await supabase
          .from('daily_closings')
          .insert([{
            location_id: effectiveLocationId,
            closing_date: activeDate,
            status: 'submitted'
          }])
          .select('id')
          .single();

        if (insertHeaderErr) throw insertHeaderErr;
        closingId = insertedHeader.id;
      } else {
        await supabase
          .from('daily_closings')
          .update({ status: 'submitted' })
          .eq('id', closingId);
      }

      // 2. Hapus item lama pada sesi ini untuk item yang sedang disimpan agar tidak duplikat, lalu insert baru
      const itemIdsToSave = targetItemsToSave.map((r) => r.item_id);
      await supabase
        .from('daily_closing_items')
        .delete()
        .eq('closing_id', closingId)
        .in('item_id', itemIdsToSave);

      const itemPayloads = targetItemsToSave.map((row) => {
        const fisik = round1Dec(row.sisa_fisik === '' ? 0 : Number(row.sisa_fisik));
        const waste = round1Dec(row.waste === '' ? 0 : Number(row.waste));
        const awal = round1Dec(Number(row.stok_awal || 0));
        const masuk = round1Dec(Number(row.stok_masuk || 0));
        const usedQty = round1Dec(Math.max(0, awal + masuk - fisik - waste));

        return {
          closing_id: closingId,
          item_id: row.item_id,
          opening_qty: awal,
          in_qty: masuk,
          waste_qty: waste,
          closing_qty: fisik,
          used_qty: usedQty
        };
      });

      const { error: detailError } = await supabase
        .from('daily_closing_items')
        .insert(itemPayloads);

      if (detailError) throw detailError;

      // 3. Sinkronkan ke branch_stocks
      const branchPayloads = targetItemsToSave.map((row) => ({
        location_id: effectiveLocationId,
        item_name: row.item_name,
        remaining_stock: round1Dec(row.sisa_fisik === '' ? 0 : Number(row.sisa_fisik)),
        unit: normalizeUnit(row.item_name, row.unit),
        category: row.category,
        last_updated: nowIso,
        last_updated_by: effectiveStaffName,
      }));

      await supabase
        .from('branch_stocks')
        .upsert(branchPayloads, { onConflict: 'location_id,item_name' });

      setMsg({
        text: `Berhasil disimpan oleh ${effectiveStaffName} untuk closing tanggal ${activeDate}! (${itemPayloads.length} item diperbarui)`,
        type: 'success',
      });

      await loadData();
    } catch (err: any) {
      console.error('Gagal simpan closing:', err);
      setMsg({
        text: `Gagal simpan: ${err.message} (Pastikan RLS policy daily_closing_items mengizinkan INSERT/DELETE atau kolom sesuai)`,
        type: 'error'
      });
    } finally {
      setSaving(false);
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchSearch = item.item_name.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCat = selectedCategory === 'Semua' || item.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [items, searchTerm, selectedCategory]);

  const groupedItems = useMemo(() => {
    const groups: Record<string, ClosingItem[]> = {
      'Bahan Utama & Dapur': [],
      'Kondimen & Pelengkap': [],
      'Minuman & Es': [],
      'Kemasan & Operasional': [],
    };

    filteredItems.forEach((item) => {
      const cat = groups[item.category] ? item.category : 'Bahan Utama & Dapur';
      groups[cat].push(item);
    });

    const ordered: { category: string; list: ClosingItem[] }[] = [];
    CATEGORY_ORDER.forEach((cat) => {
      if (groups[cat] && groups[cat].length > 0) {
        groups[cat].sort((a, b) => a.item_name.localeCompare(b.item_name));
        ordered.push({ category: cat, list: groups[cat] });
      }
    });

    return ordered;
  }, [filteredItems]);

  return (
    <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4 max-w-4xl mx-auto font-sans">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 bg-slate-50 hover:bg-slate-100 rounded-xl text-slate-600 transition-all mr-1 cursor-pointer"
              title="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <Store className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider">
              Form Tutup Toko (Sisa Fisik & Waste)
            </h3>
            <p className="text-[10px] text-slate-400">
              Input sisa fisik dan waste. Bebas disimpan bertahap oleh setiap crew.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <div className="relative flex items-center">
            <Calendar className="absolute left-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={closingDate}
              onChange={(e) => setClosingDate(e.target.value)}
              className="pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
              title="Tanggal Operasional Closing"
            />
          </div>

          <button
            type="button"
            onClick={handleSetCurrentTabZero}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            title="Set item pada tab aktif menjadi 0"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Set Tab Ini = 0</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            className="p-2 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
            title="Segarkan Data Terbaru"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari bahan cepat..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {['Semua', ...CATEGORY_ORDER].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className={`p-3 rounded-2xl text-xs font-bold flex items-center gap-2 ${
          msg.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />}
          <span>{msg.text}</span>
        </div>
      )}

      {loading ? (
        <div className="text-center py-8 text-xs text-slate-400 font-bold">Memuat daftar bahan cabang...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="overflow-x-auto max-h-[30rem] overflow-y-auto border border-slate-100 rounded-2xl">
            <table className="w-full text-left text-xs font-medium border-collapse">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-100 shadow-2xs">
                <tr className="text-[10px] uppercase text-slate-400 font-black">
                  <th className="py-2.5 px-3 min-w-[200px]">Nama Bahan / Menu</th>
                  <th className="py-2.5 px-3 text-center min-w-[70px]">Satuan</th>
                  <th className="py-2.5 px-3 text-center bg-indigo-50/60 text-indigo-900 min-w-[110px]">Sisa Fisik Nyata</th>
                  <th className="py-2.5 px-3 text-center bg-amber-50/60 text-amber-900 min-w-[110px]">Waste (Basi/Rusak)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-bold">
                {groupedItems.map(({ category, list }) => (
                  <React.Fragment key={category}>
                    <tr className="bg-indigo-50/60 border-y border-indigo-100/90">
                      <td colSpan={4} className="py-2 px-3 font-black text-indigo-900 uppercase tracking-wider text-[11px]">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block"></span>
                            <span>{category}</span>
                          </div>
                          <span className="text-[10px] font-bold text-indigo-500 normal-case tracking-normal">
                            {list.length} Bahan Baku
                          </span>
                        </div>
                      </td>
                    </tr>
                    {list.map((row) => (
                      <tr key={row.item_name} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-3 text-slate-800 uppercase font-extrabold">{row.item_name}</td>
                        <td className="py-2.5 px-3 text-center text-slate-500 font-semibold">
                          {row.unit}
                        </td>
                        <td className="py-2.5 px-3 text-center bg-indigo-50/20">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.sisa_fisik}
                            onFocus={() => handleFocus(row.item_name, 'sisa_fisik')}
                            onBlur={() => handleBlur(row.item_name, 'sisa_fisik')}
                            onChange={(e) => handleInputChange(row.item_name, 'sisa_fisik', e.target.value)}
                            className="w-24 px-2 py-1.5 text-center bg-white border border-indigo-200 rounded-xl text-slate-900 font-black focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center bg-amber-50/20">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.waste}
                            onFocus={() => handleFocus(row.item_name, 'waste')}
                            onBlur={() => handleBlur(row.item_name, 'waste')}
                            onChange={(e) => handleInputChange(row.item_name, 'waste', e.target.value)}
                            className="w-24 px-2 py-1.5 text-center bg-white border border-amber-200 rounded-xl text-amber-800 font-black focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="submit"
            disabled={saving || items.length === 0}
            className="w-full py-3.5 bg-[#5252ea] hover:bg-[#4343d6] text-white font-black text-xs rounded-xl shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Menyimpan Data...'
                : selectedCategory === 'Semua'
                ? `Simpan Semua Data Closing (${closingDate})`
                : `Simpan Kategori "${selectedCategory}" (${closingDate})`}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}