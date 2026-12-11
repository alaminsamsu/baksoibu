'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { 
  Activity, 
  RefreshCw, 
  MapPin, 
  Edit3, 
  Check, 
  X, 
  Search, 
  Layers, 
  Clock, 
  UserCheck, 
  Lock,
  Calendar,
  AlertTriangle,
  TrendingDown,
  Trash2
} from 'lucide-react';

interface RowItem {
  id: string;
  item_id: string;
  item_name: string;
  category: string;
  location_id: string;
  location_name: string;
  stok_awal: number;
  stok_masuk: number;
  terpakai: number;
  waste_qty: number;
  current_stock: number;
  unit: string;
  reported_by?: string;
  updated_at?: string;
}

interface WasteLogItem {
  id: string;
  closing_date: string;
  item_name: string;
  waste_qty: number;
  unit: string;
  location_id: string;
  location_name: string;
  reported_by: string;
  created_at?: string;
}

const CATEGORY_ORDER = [
  'Bahan Utama & Dapur',
  'Kondimen & Pelengkap',
  'Minuman & Es',
  'Kemasan & Operasional'
];

export default function BranchStockMonitor() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [dataList, setDataList] = useState<RowItem[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [selectedLocation, setSelectedLocation] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  const [isWasteModalOpen, setIsWasteModalOpen] = useState(false);
  const [wasteLogs, setWasteLogs] = useState<WasteLogItem[]>([]);
  const [wasteSearchTerm, setWasteSearchTerm] = useState('');

  const [monthlyWasteStats, setMonthlyWasteStats] = useState<{
    wasteQty: number;
    usedQty: number;
    wasteRate: number;
  }>({ wasteQty: 0, usedQty: 0, wasteRate: 0 });

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
  });

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editInitial, setEditInitial] = useState<number>(0);
  const [editReceived, setEditReceived] = useState<number>(0);
  const [editUsage, setEditUsage] = useState<number>(0);
  const [editWaste, setEditWaste] = useState<number>(0);

  const round1Dec = (num: number) => Math.round((Number(num) || 0) * 10) / 10;

  const formatQty = (num: number | null | undefined) => {
    if (num === null || num === undefined || isNaN(num) || num === 0) return '0';
    const rounded = round1Dec(num);
    return rounded % 1 === 0 ? rounded.toString() : rounded.toFixed(1);
  };

  const cleanLocationName = (name?: string) => {
    if (!name) return 'Outlet';
    return `Outlet ${name.replace(/^outlet\s+/i, '').trim()}`;
  };

  const cleanName = (name?: string) => {
    return (name || '').trim().toUpperCase().replace(/\s+/g, ' ');
  };

  const normalizeUnit = (itemName: string, rawUnit?: string) => {
    const lower = (itemName || '').toLowerCase();
    if (lower.includes('bihun') || lower.includes('kwetiau') || lower.includes('kwetiaw')) {
      return 'kg';
    }
    if (lower.includes('kecap nasional')) {
      return 'Liter';
    }
    if (lower.includes('air mineral') || lower.includes('air botol')) {
      return 'Pcs';
    }
    if (lower.includes('bumbu kuah')) {
      return 'Bungkus';
    }
    return rawUnit || 'Pcs';
  };

  useEffect(() => {
    const saved = localStorage.getItem('baksoibu_active_staff');
    if (saved) {
      try {
        const u = JSON.parse(saved);
        setCurrentUser(u);
        const roleUpper = (u.role || u.role_name || '').toUpperCase();
        const isBranchCrew = roleUpper.includes('CREW') || roleUpper.includes('LEADER') || roleUpper.includes('KASIR');
        if (u.location_id && isBranchCrew && !roleUpper.includes('OWNER') && !roleUpper.includes('ADMIN')) {
          setSelectedLocation(String(u.location_id));
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const rawRole = (currentUser?.role || currentUser?.role_name || '').toUpperCase();
  const isLeader = rawRole.includes('LEADER');
  const isAdmin = rawRole.includes('ADMIN');
  const isOwner = rawRole.includes('OWNER') || rawRole.includes('EXECUTIVE');
  const isCrew = rawRole.includes('CREW') || rawRole.includes('KASIR');
  const isOutletStaff = (isCrew || isLeader) && !isOwner && !isAdmin;
  const canEdit = isLeader || isAdmin || isOwner;

  const normalizeCategory = (rawCat?: string, itemName?: string) => {
    const cat = (rawCat || '').trim();
    const name = cleanName(itemName);

    if (
      cat === 'Bahan Utama & Dapur' || 
      cat === 'Bahan Dapur & Bumbu' ||
      cat === 'Sayur, Mie & Pelengkap' ||
      cat === 'Bakso & Olahan Frozen' ||
      name.includes('AYAM') ||
      name.includes('BUMBU') ||
      name.includes('MASAKO') ||
      name.includes('GARAM') ||
      name.includes('LADAKU') ||
      name.includes('VITSIN') ||
      name.includes('MSG') ||
      name.includes('MINYAK') ||
      name.includes('TELUR') ||
      name.includes('BAKSO') ||
      name.includes('BIHUN') ||
      name.includes('BAWANG') ||
      name.includes('BURAS') ||
      name.includes('CUKA') ||
      name.includes('TAHU') ||
      name.includes('DAUN') ||
      name.includes('JERUK') ||
      name.includes('KOL') ||
      name.includes('KACANG') ||
      name.includes('KERUPUK')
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
      name.includes('SEDOTAN') || 
      name.includes('PIPET') || 
      name.includes('TISU') || 
      name.includes('TISSUE') || 
      name.includes('PLASTIK') || 
      name.includes('CUP') || 
      name.includes('KERTAS') || 
      name.includes('TALI')
    ) {
      return 'Kemasan & Operasional';
    }

    return 'Bahan Utama & Dapur';
  };

  const fetchLiveStockMovement = async () => {
    setLoading(true);
    try {
      const { data: locData } = await supabase.from('locations').select('id, name');
      if (locData) setLocations(locData);

      const locNameMap: Record<string, string> = {};
      (locData || []).forEach((l) => {
        locNameMap[String(l.id)] = cleanLocationName(l.name);
      });

      const { data: masterItems } = await supabase.from('items').select('id, name, category, uom');
      const itemById: Record<string, { id: string; name: string; category: string; uom: string }> = {};
      const itemByCleanName: Record<string, { id: string; name: string; category: string; uom: string }> = {};
      (masterItems || []).forEach((it) => {
        itemById[it.id] = it;
        itemByCleanName[cleanName(it.name)] = it;
      });

      const effectiveFilterLoc = isOutletStaff && currentUser?.location_id 
        ? String(currentUser.location_id) 
        : selectedLocation;

      let branchQuery = supabase.from('branch_stocks').select('*, locations(name)').limit(2000);
      if (effectiveFilterLoc !== 'all') {
        branchQuery = branchQuery.eq('location_id', effectiveFilterLoc);
      }

      const { data: stocks, error: stockErr } = await branchQuery;
      if (stockErr) throw stockErr;

      // Hitung tanggal kemarin
      const currDateObj = new Date(selectedDate + 'T00:00:00');
      const prevDateObj = new Date(currDateObj);
      prevDateObj.setDate(prevDateObj.getDate() - 1);
      const yesterdayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(prevDateObj);

      // Ambil header daily_closings dari awal bulan terpilih hingga tanggal terpilih (mencakup kemarin & hari ini)
      const activeYearMonth = selectedDate.substring(0, 7);
      const queryStartDate = yesterdayStr < `${activeYearMonth}-01` ? yesterdayStr : `${activeYearMonth}-01`;
      const queryEndDate = `${activeYearMonth}-31`;

      let headerQuery = supabase
        .from('daily_closings')
        .select('id, closing_date, location_id, created_at')
        .gte('closing_date', queryStartDate)
        .lte('closing_date', queryEndDate)
        .limit(5000);

      if (effectiveFilterLoc !== 'all') {
        headerQuery = headerQuery.eq('location_id', effectiveFilterLoc);
      }

      const { data: closingHeaders } = await headerQuery;

      const headerMap: Record<string, { closing_date: string; location_id: string; created_at?: string }> = {};
      (closingHeaders || []).forEach((h) => {
        headerMap[h.id] = {
          closing_date: h.closing_date,
          location_id: String(h.location_id),
          created_at: h.created_at,
        };
      });

      const headerIds = Object.keys(headerMap);
      let allDetailItems: any[] = [];
      if (headerIds.length > 0) {
        const { data: details } = await supabase
          .from('daily_closing_items')
          .select('id, closing_id, item_id, opening_qty, in_qty, waste_qty, closing_actual_qty, consumption_qty')
          .in('closing_id', headerIds)
          .limit(10000);
        allDetailItems = details || [];
      }

      // Pisahkan rincian kemarin, hari ini, dan 1 bulan penuh
      const yesterdayDetails = allDetailItems.filter(
        (d) => headerMap[d.closing_id]?.closing_date === yesterdayStr
      );
      const todayDetails = allDetailItems.filter(
        (d) => headerMap[d.closing_id]?.closing_date === selectedDate
      );
      const monthDetails = allDetailItems.filter((d) => {
        const cDate = headerMap[d.closing_id]?.closing_date || '';
        return cDate >= `${activeYearMonth}-01` && cDate <= `${activeYearMonth}-31`;
      });

      // Statistik & Log Waste Bulanan dari daily_closing_items
      const totalMonthWaste = round1Dec(monthDetails.reduce((sum, d) => sum + Number(d.waste_qty || 0), 0));
      const totalMonthUsed = round1Dec(monthDetails.reduce((sum, d) => sum + Number(d.consumption_qty || 0), 0));
      const baseMovement = round1Dec(totalMonthUsed + totalMonthWaste);
      const wasteRate = baseMovement > 0 ? (totalMonthWaste / baseMovement) * 100 : 0;

      setMonthlyWasteStats({
        wasteQty: totalMonthWaste,
        usedQty: totalMonthUsed,
        wasteRate: parseFloat(wasteRate.toFixed(1)),
      });

      const rawLogs: WasteLogItem[] = monthDetails
        .filter((d) => Number(d.waste_qty || 0) > 0)
        .map((d) => {
          const hdr = headerMap[d.closing_id];
          const meta = itemById[d.item_id];
          const rawItemName = meta?.name || 'Item';
          const locId = hdr?.location_id || '';
          return {
            id: d.id,
            closing_date: hdr?.closing_date || '',
            item_name: cleanName(rawItemName),
            waste_qty: round1Dec(Number(d.waste_qty || 0)),
            unit: normalizeUnit(rawItemName, meta?.uom),
            location_id: locId,
            location_name: locNameMap[locId] || 'Outlet',
            reported_by: 'Crew Closing',
            created_at: hdr?.created_at,
          };
        })
        .sort((a, b) => b.closing_date.localeCompare(a.closing_date));

      setWasteLogs(rawLogs);

      // Pergerakan barang masuk hari terpilih dari stock_movements
      let moveQuery = supabase
        .from('stock_movements')
        .select('item_name, quantity, location_id, created_at, movement_type')
        .limit(3000);

      if (effectiveFilterLoc !== 'all') {
        moveQuery = moveQuery.eq('location_id', effectiveFilterLoc);
      }
      const { data: moveData } = await moveQuery;

      const todayMoves = (moveData || []).filter((m) => {
        if (!m.created_at) return false;
        const isMasuk = m.movement_type === 'MASUK' || m.movement_type === 'IN';
        if (!isMasuk) return false;
        const dStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date(m.created_at));
        return dStr === selectedDate;
      });

      const rows: RowItem[] = (stocks || []).map((s: any) => {
        const normalizedName = cleanName(s.item_name);
        const itemMeta = itemByCleanName[normalizedName];
        const category = normalizeCategory(s.category || itemMeta?.category, s.item_name);
        const unit = normalizeUnit(s.item_name, s.unit || itemMeta?.uom);

        const yest = yesterdayDetails.find((y) => {
          const hdr = headerMap[y.closing_id];
          return String(hdr?.location_id) === String(s.location_id) && y.item_id === itemMeta?.id;
        });

        const closed = todayDetails.find((c) => {
          const hdr = headerMap[c.closing_id];
          return String(hdr?.location_id) === String(s.location_id) && c.item_id === itemMeta?.id;
        });

        const awal = round1Dec(
          yest
            ? Number(yest.closing_actual_qty || 0)
            : closed
            ? Number(closed.opening_qty || 0)
            : Number(s.initial_stock || 0)
        );

        const moveMasuk = todayMoves
          .filter((m) => String(m.location_id) === String(s.location_id) && cleanName(m.item_name) === normalizedName)
          .reduce((sum, curr) => sum + Number(curr.quantity || 0), 0);

        const masuk = round1Dec(closed && Number(closed.in_qty || 0) > 0 ? Number(closed.in_qty) : moveMasuk);
        const waste = round1Dec(closed ? Number(closed.waste_qty || 0) : 0);
        const terpakai = round1Dec(closed ? Number(closed.consumption_qty || 0) : 0);
        const sisaAkhir = round1Dec(closed ? Number(closed.closing_actual_qty || 0) : Math.max(0, awal + masuk));
        const closedHeader = closed ? headerMap[closed.closing_id] : undefined;

        return {
          id: s.id,
          item_id: itemMeta?.id || '',
          item_name: normalizedName,
          category,
          location_id: s.location_id,
          location_name: cleanLocationName(s.locations?.name),
          stok_awal: awal,
          stok_masuk: masuk,
          terpakai: terpakai,
          waste_qty: waste,
          current_stock: sisaAkhir,
          unit: unit,
          reported_by: s.last_updated_by || s.updated_by || 'Sistem',
          updated_at: closedHeader?.created_at || s.last_updated || s.updated_at,
        };
      });

      setDataList(rows);
    } catch (err: any) {
      console.error('Error load movement:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveStockMovement();
  }, [selectedDate, selectedLocation, currentUser]);

  const handleStartEdit = (row: RowItem) => {
    if (!canEdit) {
      alert('Hanya Leader atau Owner yang berhak mengoreksi stok.');
      return;
    }
    setEditingKey(row.id);
    setEditInitial(round1Dec(row.stok_awal));
    setEditReceived(round1Dec(row.stok_masuk));
    setEditUsage(round1Dec(row.terpakai));
    setEditWaste(round1Dec(row.waste_qty));
  };

  const handleSaveEdit = async (row: RowItem) => {
    try {
      const editorName = currentUser?.active_staff_name || currentUser?.username || 'Leader';
      const cleanInit = round1Dec(editInitial);
      const cleanRec = round1Dec(editReceived);
      const cleanUse = round1Dec(editUsage);
      const cleanWst = round1Dec(editWaste);
      const calculatedEnd = round1Dec(Math.max(0, (cleanInit + cleanRec) - cleanUse - cleanWst));
      const nowIso = new Date().toISOString();
      const unit = normalizeUnit(row.item_name, row.unit);

      // Pastikan item_id tersedia
      let targetItemId = row.item_id;
      if (!targetItemId) {
        const { data: itemRow } = await supabase
          .from('items')
          .select('id, name')
          .ilike('name', row.item_name)
          .limit(1)
          .single();
        targetItemId = itemRow?.id || '';
      }

      if (!targetItemId) {
        throw new Error(`Master item "${row.item_name}" tidak ditemukan di tabel items.`);
      }

      // 1. Cari atau buat header daily_closings untuk cabang & tanggal ini
      const { data: existingHeaders, error: fetchHeaderErr } = await supabase
        .from('daily_closings')
        .select('id')
        .eq('location_id', row.location_id)
        .eq('closing_date', selectedDate)
        .limit(1);

      if (fetchHeaderErr) throw fetchHeaderErr;

      let closingId = existingHeaders?.[0]?.id;
      if (!closingId) {
        const { data: insertedHeader, error: insertHeaderErr } = await supabase
          .from('daily_closings')
          .insert([{
            location_id: row.location_id,
            closing_date: selectedDate,
            status: 'draft',
          }])
          .select('id')
          .single();

        if (insertHeaderErr) throw insertHeaderErr;
        closingId = insertedHeader.id;
      }

      // 2. Ganti baris item pada daily_closing_items
      await supabase
        .from('daily_closing_items')
        .delete()
        .eq('closing_id', closingId)
        .eq('item_id', targetItemId);

      const { error: detailErr } = await supabase
        .from('daily_closing_items')
        .insert([{
          closing_id: closingId,
          item_id: targetItemId,
          opening_qty: cleanInit,
          in_qty: cleanRec,
          waste_qty: cleanWst,
          closing_actual_qty: calculatedEnd,
          consumption_qty: cleanUse,
        }]);

      if (detailErr) throw detailErr;

      // 3. Sinkronkan ke branch_stocks
      await supabase
        .from('branch_stocks')
        .upsert({
          location_id: row.location_id,
          item_name: row.item_name,
          remaining_stock: calculatedEnd,
          unit: unit,
          category: row.category,
          last_updated: nowIso,
          last_updated_by: `${editorName} (Koreksi)`,
        }, { onConflict: 'location_id,item_name' });

      setEditingKey(null);
      await fetchLiveStockMovement();
    } catch (err: any) {
      alert('Gagal simpan koreksi: ' + err.message);
    }
  };

  const filteredData = useMemo(() => {
    return dataList.filter((item) => {
      const matchSearch = item.item_name.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCat = selectedCategory === 'Semua' || item.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [dataList, searchTerm, selectedCategory]);

  const groupedData = useMemo(() => {
    const groups: Record<string, RowItem[]> = {
      'Bahan Utama & Dapur': [],
      'Kondimen & Pelengkap': [],
      'Minuman & Es': [],
      'Kemasan & Operasional': [],
    };

    filteredData.forEach((item) => {
      const cat = groups[item.category] ? item.category : 'Bahan Utama & Dapur';
      groups[cat].push(item);
    });

    const ordered: { category: string; items: RowItem[] }[] = [];
    CATEGORY_ORDER.forEach((cat) => {
      if (groups[cat] && groups[cat].length > 0) {
        groups[cat].sort((a, b) => a.item_name.localeCompare(b.item_name));
        ordered.push({ category: cat, items: groups[cat] });
      }
    });

    return ordered;
  }, [filteredData]);

  const filteredWasteLogs = useMemo(() => {
    if (!wasteSearchTerm.trim()) return wasteLogs;
    const term = wasteSearchTerm.toLowerCase();
    return wasteLogs.filter((log) => 
      log.item_name.toLowerCase().includes(term) ||
      log.location_name.toLowerCase().includes(term) ||
      log.closing_date.includes(term) ||
      log.reported_by.toLowerCase().includes(term)
    );
  }, [wasteLogs, wasteSearchTerm]);

  const formatDateTimeWita = (isoString?: string) => {
    if (!isoString) return { dateStr: '-', timeStr: '' };
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return { dateStr: '-', timeStr: '' };

    const dateStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: 'numeric',
      month: 'short',
    }).format(date);

    const timeStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date) + ' WITA';

    return { dateStr, timeStr };
  };

  const activeLocationDisplayName = useMemo(() => {
    if (isOutletStaff) return cleanLocationName(currentUser?.location_name);
    if (selectedLocation === 'all') return 'Semua Cabang (Agregat)';
    const found = locations.find((l) => String(l.id) === String(selectedLocation));
    return cleanLocationName(found?.name);
  }, [isOutletStaff, currentUser, selectedLocation, locations]);

  return (
    <div className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-xs font-sans">
      <div className="p-6 border-b border-slate-100 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-200">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900 tracking-tight">
              Monitor Pergerakan Stok Cabang
            </h2>
            <p className="text-xs font-medium text-slate-400">
              (Stok Awal + Masuk) - Terpakai - Waste = <b>Stok Akhir</b>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex items-center">
            <Calendar className="absolute left-3 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
            />
          </div>

          {isOutletStaff ? (
            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-bold text-slate-600">
              <Lock className="w-3.5 h-3.5 text-indigo-600" />
              <span>{cleanLocationName(currentUser?.location_name)}</span>
            </div>
          ) : (
            <div className="relative flex-1 sm:w-48">
              <MapPin className="absolute left-3.5 top-3 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="all">Semua Cabang</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {cleanLocationName(loc.name)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={fetchLiveStockMovement}
            title="Segarkan Data"
            className="p-2.5 text-slate-400 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 rounded-2xl border border-slate-100 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-5 bg-[#fafbfe] border-b border-slate-100">
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-xs flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] font-bold">
              <span>Item Dipantau</span>
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-1">{filteredData.length}</p>
            <span className="text-[10px] text-slate-400 font-semibold">
              Master bahan baku {activeLocationDisplayName}
            </span>
          </div>
        </div>

        <div 
          onClick={() => setIsWasteModalOpen(true)}
          role="button"
          tabIndex={0}
          title="Klik untuk melihat rincian waste bahan bulan ini"
          className="bg-white p-4 rounded-2xl border border-slate-100 shadow-xs flex items-center justify-between hover:border-amber-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div>
            <div className="flex items-center gap-1.5 text-amber-600 text-[11px] font-bold">
              <span>Persentase Waste Bulanan</span>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-[9px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded-md border border-amber-200 ml-1">
                Buka Log
              </span>
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <p className={`text-2xl font-black ${monthlyWasteStats.wasteRate > 3 ? 'text-rose-600' : 'text-amber-600'}`}>
                {monthlyWasteStats.wasteRate}%
              </p>
              <span className="text-[11px] font-bold text-slate-400">
                ({formatQty(monthlyWasteStats.wasteQty)} unit terbuang)
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-semibold group-hover:text-indigo-600 transition-colors flex items-center gap-1">
              Bulan {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(selectedDate))} • {activeLocationDisplayName}
            </span>
          </div>

          <div className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all group-hover:scale-110 ${monthlyWasteStats.wasteRate > 3 ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'}`}>
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>
      </div>

      <div className="p-4 border-b border-slate-100 space-y-3">
        <div className="relative">
          <Search className="absolute left-4 top-3 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama barang..."
            className="w-full pl-11 pr-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {['Semua', ...CATEGORY_ORDER].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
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

      <div className="overflow-x-auto max-h-[34rem] overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50/90 sticky top-0 border-b border-slate-100 z-10 backdrop-blur-xs">
            <tr className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
              <th className="py-3 px-4 min-w-[200px]">Nama Barang & Cabang</th>
              <th className="py-3 px-3 text-right min-w-[90px]">Stok Awal</th>
              <th className="py-3 px-3 text-right text-emerald-600 min-w-[85px]">+ Masuk</th>
              <th className="py-3 px-3 text-right text-indigo-600 min-w-[85px]">Terpakai</th>
              <th className="py-3 px-3 text-right text-amber-600 min-w-[85px]">Waste</th>
              <th className="py-3 px-3 text-right font-black text-slate-900 bg-amber-50/80 min-w-[100px]">= Stok Akhir</th>
              <th className="py-3 px-4 text-right min-w-[140px]">Terakhir Update</th>
              {canEdit && <th className="py-3 px-4 text-center min-w-[80px]">Koreksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
            {loading ? (
              <tr>
                <td colSpan={canEdit ? 8 : 7} className="py-12 text-center text-slate-400 font-bold">
                  Memuat data pergerakan stok...
                </td>
              </tr>
            ) : groupedData.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 8 : 7} className="py-12 text-center text-slate-400 font-bold">
                  Tidak ada barang yang cocok.
                </td>
              </tr>
            ) : (
              groupedData.map(({ category, items }) => (
                <React.Fragment key={category}>
                  <tr className="bg-indigo-50/60 border-y border-indigo-100/90">
                    <td colSpan={canEdit ? 8 : 7} className="py-2.5 px-4 font-black text-indigo-900 uppercase tracking-wider text-[11px]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block"></span>
                          <span>{category}</span>
                        </div>
                        <span className="text-[10px] font-bold text-indigo-500 normal-case tracking-normal">
                          {items.length} Bahan Baku Terdaftar
                        </span>
                      </div>
                    </td>
                  </tr>

                  {items.map((row) => {
                    const isEditing = editingKey === row.id;
                    const previewEnd = Math.max(0, round1Dec((editInitial + editReceived) - editUsage - editWaste));
                    const { dateStr, timeStr } = formatDateTimeWita(row.updated_at);

                    return (
                      <tr key={row.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-slate-900 uppercase leading-tight">{row.item_name}</div>
                          <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                            {row.location_name} • <span className="text-slate-500 font-bold">{row.unit}</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-bold text-slate-700">
                          {isEditing ? (
                            <input
                              type="number"
                              step="any"
                              value={editInitial}
                              onChange={(e) => setEditInitial(parseFloat(e.target.value) || 0)}
                              className="w-16 px-1.5 py-1 border border-indigo-500 rounded-lg text-right text-xs font-bold bg-white focus:outline-none"
                            />
                          ) : (
                            `${formatQty(row.stok_awal)} ${row.unit}`
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-black text-emerald-600">
                          {isEditing ? (
                            <input
                              type="number"
                              step="any"
                              value={editReceived}
                              onChange={(e) => setEditReceived(parseFloat(e.target.value) || 0)}
                              className="w-16 px-1.5 py-1 border border-emerald-500 rounded-lg text-right text-xs font-bold bg-white text-emerald-600 focus:outline-none"
                            />
                          ) : (
                            row.stok_masuk > 0 ? `+${formatQty(row.stok_masuk)}` : '0'
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-black text-indigo-600">
                          {isEditing ? (
                            <input
                              type="number"
                              step="any"
                              value={editUsage}
                              onChange={(e) => setEditUsage(parseFloat(e.target.value) || 0)}
                              className="w-16 px-1.5 py-1 border border-indigo-500 rounded-lg text-right text-xs font-bold bg-white text-indigo-600 focus:outline-none"
                            />
                          ) : (
                            row.terpakai > 0 ? `-${formatQty(row.terpakai)}` : '0'
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-bold text-amber-600">
                          {isEditing ? (
                            <input
                              type="number"
                              step="any"
                              value={editWaste}
                              onChange={(e) => setEditWaste(parseFloat(e.target.value) || 0)}
                              className="w-16 px-1.5 py-1 border border-amber-500 rounded-lg text-right text-xs font-bold bg-white text-amber-600 focus:outline-none"
                            />
                          ) : (
                            row.waste_qty > 0 ? `-${formatQty(row.waste_qty)}` : '0'
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-black text-slate-900 bg-amber-50/80">
                          <span className="text-sm font-black text-slate-900">
                            {formatQty(isEditing ? previewEnd : row.current_stock)}{' '}
                            <span className="text-[10px] font-bold text-slate-500">{row.unit}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="font-black text-slate-800 text-[11px] flex items-center justify-end gap-1">
                            <UserCheck className="w-3 h-3 text-indigo-600" />
                            <span>{row.reported_by || 'Sistem'}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1 mt-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            <span>{dateStr} • {timeStr}</span>
                          </div>
                        </td>

                        {canEdit && (
                          <td className="py-3 px-4 text-center">
                            {isEditing ? (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(row)}
                                  title="Simpan Koreksi"
                                  className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  title="Batal"
                                  className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(row)}
                                title="Koreksi Angka Stok"
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Log Waste Bulanan */}
      {isWasteModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-2xl w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Log Rincian Waste Bulanan</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Periode {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(selectedDate))} • {activeLocationDisplayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWasteModalOpen(false)}
                className="p-2 bg-white hover:bg-slate-100 rounded-xl text-slate-500 border border-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={wasteSearchTerm}
                  onChange={(e) => setWasteSearchTerm(e.target.value)}
                  placeholder="Cari nama barang, cabang, atau tanggal waste..."
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-100 text-[10px] uppercase text-slate-400 font-black">
                  <tr>
                    <th className="py-2.5 px-4">Tanggal</th>
                    <th className="py-2.5 px-4">Cabang</th>
                    <th className="py-2.5 px-4">Nama Bahan</th>
                    <th className="py-2.5 px-4 text-right">Jumlah Waste</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredWasteLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400 font-bold">
                        Tidak ada catatan waste pada bulan ini.
                      </td>
                    </tr>
                  ) : (
                    filteredWasteLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-bold text-slate-700">
                          {new Date(log.closing_date + 'T00:00:00').toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 font-semibold">{log.location_name}</td>
                        <td className="py-2.5 px-4 font-extrabold text-slate-900 uppercase">{log.item_name}</td>
                        <td className="py-2.5 px-4 text-right font-black text-amber-600">
                          {formatQty(log.waste_qty)} {log.unit}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}