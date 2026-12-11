'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { 
  Briefcase, 
  LogOut, 
  ShoppingBag, 
  Activity, 
  RefreshCw,
  MapPin,
  Download,
  Calendar,
  FileSpreadsheet,
  Users,
  BarChart3,
  Printer,
  Store,
  CheckCircle2,
  Clock,
  Trash2
} from 'lucide-react';
import BranchStockMonitor from '@/components/outlet/components/shared/BranchStockMonitor';
import LiveExecutiveSummary from '@/components/hr/LiveExecutiveSummary';
import StockUsageAnalytics from '@/components/outlet/components/shared/StockUsageAnalytics';

export default function AdminDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'orders' | 'monitor' | 'rekap' | 'live_hr' | 'konsumsi'>('orders');
  const [orderRequests, setOrderRequests] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [selectedLoc, setSelectedLoc] = useState('all');
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Tanggal default operasional WITA (Cutoff jam 06:00 WITA)
  const getOperationalDate = () => {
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

  const [orderFilterDate, setOrderFilterDate] = useState<string>(getOperationalDate());
  const [periodType, setPeriodType] = useState<'weekly' | 'monthly'>('weekly');
  const [downloadingUsage, setDownloadingUsage] = useState(false);
  const [downloadingOrders, setDownloadingOrders] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('baksoibu_active_staff');
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch (e) {
        console.error(e);
      }
    }
    fetchOrdersAndLocations();
  }, [orderFilterDate, selectedLoc]);

  const fetchOrdersAndLocations = async () => {
    setLoading(true);
    try {
      const { data: locs } = await supabase.from('locations').select('*');
      if (locs) setLocations(locs);

      // Konversi rentang waktu WITA (UTC+8) ke UTC ISO
      const startWita = new Date(`${orderFilterDate}T00:00:00+08:00`).toISOString();
      const endWita = new Date(`${orderFilterDate}T23:59:59+08:00`).toISOString();

      let query = supabase
        .from('order_requests')
        .select('*, locations(name)')
        .gte('created_at', startWita)
        .lte('created_at', endWita)
        .order('created_at', { ascending: false });

      if (selectedLoc !== 'all') {
        query = query.eq('location_id', selectedLoc);
      }

      const { data: orders, error } = await query;
      if (error) throw error;
      setOrderRequests(orders || []);
    } catch (err: any) {
      console.error('Error load orders:', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('baksoibu_active_staff');
    router.push('/login');
  };

  // Hapus Baris Belanja Khusus Admin
  const handleDeleteOrder = async (id: string, itemName: string) => {
    const isConfirm = window.confirm(`Apakah Anda yakin ingin menghapus "${itemName}" dari daftar belanja?`);
    if (!isConfirm) return;

    setDeletingId(id);
    try {
      const { error } = await supabase
        .from('order_requests')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setOrderRequests((prev) => prev.filter((item) => item.id !== id));
    } catch (err: any) {
      alert(`Gagal menghapus item: ${err.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredOrders = orderRequests;

  // Kelompokkan per Vendor
  const groupedOrdersByVendor = useMemo(() => {
    const groups: Record<string, any[]> = {};
    filteredOrders.forEach((o) => {
      const vendor = (o.target_type || o.source_type || 'RUMAH PRODUKSI').toUpperCase();
      if (!groups[vendor]) groups[vendor] = [];
      groups[vendor].push(o);
    });
    return groups;
  }, [filteredOrders]);

  // Statistik Order
  const orderStats = useMemo(() => {
    const totalItems = filteredOrders.length;
    const orderedByLeaderCount = filteredOrders.filter((o) => o.is_ordered_by_leader || o.status === 'ORDERED_BY_LEADER').length;
    const needAdminActionCount = totalItems - orderedByLeaderCount;
    return {
      totalItems,
      orderedByLeaderCount,
      needAdminActionCount
    };
  }, [filteredOrders]);

  // Download CSV
  const handleDownloadOrderCSV = () => {
    if (filteredOrders.length === 0) {
      alert('Tidak ada permintaan belanja pada tanggal yang dipilih.');
      return;
    }
    setDownloadingOrders(true);
    try {
      const headers = [
        'Tanggal Belanja',
        'Outlet Cabang',
        'Vendor / Supplier',
        'Nama Bahan / Barang',
        'Jumlah Qty',
        'Satuan',
        'Status Pemesanan',
        'Dipesan Oleh Leader?',
        'Petugas Pengaju',
        'Catatan'
      ];

      const rows = filteredOrders.map((o) => {
        const isLeader = o.is_ordered_by_leader || o.status === 'ORDERED_BY_LEADER';
        return [
          `"${orderFilterDate}"`,
          `"${o.locations?.name || 'Cabang'}"`,
          `"${o.target_type || o.source_type || 'RUMAH PRODUKSI'}"`,
          `"${o.item_name}"`,
          Number(o.quantity || 0),
          `"${o.unit || 'Pcs'}"`,
          `"${isLeader ? 'SUDAH DIORDER LEADER' : 'PERLU DIBELI ADMIN'}"`,
          `"${isLeader ? 'YA' : 'TIDAK'}"`,
          `"${o.requested_by || '-'}"`,
          `"${(o.notes || '').replace(/"/g, '""')}"`
        ].join(';');
      });

      const csvContent = 'sep=;\r\n' + [headers.join(';'), ...rows].join('\r\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Lembar_Permintaan_Belanja_${orderFilterDate}_${selectedLoc}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingOrders(false);
    }
  };

  const handlePrintWorksheet = () => {
    if (filteredOrders.length === 0) {
      alert('Tidak ada lembar belanja untuk dicetak.');
      return;
    }
    window.print();
  };

  const cleanName = (name?: string) => (name || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const round1Dec = (num: number) => Math.round((Number(num) || 0) * 10) / 10;

  const handleDownloadReport = async () => {
    setDownloadingUsage(true);
    try {
      const now = new Date();
      const pastDays = periodType === 'weekly' ? 7 : 30;
      const startDate = new Date();
      startDate.setDate(now.getDate() - pastDays);
      const startDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(startDate);
      const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(now);

      const { data: items } = await supabase.from('items').select('id, name, category, uom');
      const itemByCleanName: Record<string, { id: string; name: string; category: string; uom: string }> = {};
      (items || []).forEach((it) => {
        itemByCleanName[cleanName(it.name)] = it;
      });
      
      let stockQuery = supabase.from('branch_stocks').select('*, locations(name)');
      if (selectedLoc !== 'all') {
        stockQuery = stockQuery.eq('location_id', selectedLoc);
      }
      const { data: stocks } = await stockQuery;

      let recQuery = supabase
        .from('receptions')
        .select('item_name, quantity, location_id')
        .gte('created_at', `${startDateStr}T00:00:00Z`);
      if (selectedLoc !== 'all') {
        recQuery = recQuery.eq('location_id', selectedLoc);
      }
      const { data: recData } = await recQuery;

      // 1. Ambil header daily_closings sesuai rentang waktu
      let headerQuery = supabase
        .from('daily_closings')
        .select('id, location_id, closing_date')
        .gte('closing_date', startDateStr)
        .lte('closing_date', todayStr);
      if (selectedLoc !== 'all') {
        headerQuery = headerQuery.eq('location_id', selectedLoc);
      }
      const { data: closingHeaders, error: hErr } = await headerQuery;
      if (hErr) throw hErr;

      const headerMap: Record<string, { location_id: string; closing_date: string }> = {};
      (closingHeaders || []).forEach((h) => {
        headerMap[h.id] = { location_id: String(h.location_id), closing_date: h.closing_date };
      });

      // 2. Ambil detail dari daily_closing_items
      const headerIds = Object.keys(headerMap);
      let detailItems: any[] = [];
      if (headerIds.length > 0) {
        const { data: details, error: dErr } = await supabase
          .from('daily_closing_items')
          .select('closing_id, item_id, opening_qty, in_qty, waste_qty, closing_actual_qty, consumption_qty')
          .in('closing_id', headerIds);
        if (dErr) throw dErr;
        detailItems = details || [];
      }

      const reportRows: any[] = [];

      (stocks || []).forEach((s: any) => {
        const normName = cleanName(s.item_name);
        const itemMeta = itemByCleanName[normName];

        const matchedDetails = detailItems.filter((d) => {
          const hdr = headerMap[d.closing_id];
          return hdr && String(hdr.location_id) === String(s.location_id) && d.item_id === itemMeta?.id;
        });

        // Urutkan kronologis dari paling lama ke paling baru
        const sortedDetails = [...matchedDetails].sort((a, b) => {
          const dateA = headerMap[a.closing_id]?.closing_date || '';
          const dateB = headerMap[b.closing_id]?.closing_date || '';
          return dateA.localeCompare(dateB);
        });

        const itemInFromRec = (recData || [])
          .filter((r) => String(r.location_id) === String(s.location_id) && cleanName(r.item_name) === normName)
          .reduce((sum, curr) => sum + Number(curr.quantity || 0), 0);

        const itemInFromClosing = sortedDetails.reduce((sum, curr) => sum + Number(curr.in_qty || 0), 0);
        const totalMasuk = round1Dec(itemInFromClosing > 0 ? itemInFromClosing : itemInFromRec);

        const itemWaste = round1Dec(sortedDetails.reduce((sum, curr) => sum + Number(curr.waste_qty || 0), 0));
        const totalConsumption = round1Dec(sortedDetails.reduce((sum, curr) => sum + Number(curr.consumption_qty || 0), 0));

        const earliestClosing = sortedDetails[0];
        const latestClosing = sortedDetails[sortedDetails.length - 1];

        const initialStock = round1Dec(
          earliestClosing ? Number(earliestClosing.opening_qty || 0) : Number(s.initial_stock || 0)
        );
        const closingStock = round1Dec(
          latestClosing ? Number(latestClosing.closing_actual_qty || 0) : Number(s.remaining_stock || 0)
        );
        
        const usage = sortedDetails.length > 0
          ? totalConsumption
          : round1Dec(Math.max(0, (initialStock + totalMasuk) - closingStock - itemWaste));

        reportRows.push({
          cabang: s.locations?.name || 'Cabang',
          item: s.item_name,
          kategori: itemMeta?.category || s.category || 'Lain-lain',
          stokAwal: initialStock,
          totalMasuk: totalMasuk,
          sisaClosing: closingStock,
          totalWaste: itemWaste,
          totalPemakaian: usage,
          satuan: s.unit || itemMeta?.uom || 'Pcs'
        });
      });

      const headers = [
        'Nama Cabang',
        'Kategori',
        'Nama Bahan/Barang',
        'Stok Awal Periode',
        'Total Masuk',
        'Sisa Fisik Terakhir',
        'Total Waste (Basi/Rusak)',
        'Akumulasi Pemakaian Riil',
        'Satuan'
      ];

      const csvContent = 'sep=;\r\n' + [
        headers.join(';'),
        ...reportRows.map(r => 
          `"${r.cabang}";"${r.kategori}";"${r.item}";${r.stokAwal};${r.totalMasuk};${r.sisaClosing};${r.totalWaste};${r.totalPemakaian};"${r.satuan}"`
        )
      ].join('\r\n');

      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Rekap_Pemakaian_BaksoIbu_${periodType === 'weekly' ? 'Mingguan' : 'Bulanan'}_${todayStr}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      alert('Gagal mendownload rekap: ' + err.message);
    } finally {
      setDownloadingUsage(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fd] text-slate-800 flex flex-col font-sans">
      {/* CSS Khusus Mode Cetak / PDF */}
      <style jsx global>{`
        @media print {
          body {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 10mm !important;
          }
          header, nav, .no-print {
            display: none !important;
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        }
      `}</style>

      {/* Header Bar */}
      <header className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-200">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black tracking-tight text-slate-900 leading-none">
              Bakso Ibu Admin Operasional
            </h1>
            <p className="text-[11px] font-semibold text-slate-400 mt-1">
              Pusat Pengadaan, Rekap Pemakaian & Kontrol Stok
            </p>
          </div>
        </div>

        {/* 5 Tab Navigasi Admin */}
        <div className="flex items-center gap-1 bg-white px-3 py-1.5 rounded-full shadow-sm shadow-slate-200/60 border border-slate-100 text-xs font-bold text-slate-500 overflow-x-auto">
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'orders' ? 'bg-indigo-600 text-white shadow-sm' : 'hover:text-slate-800'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Permintaan Belanja
          </button>

          <button
            onClick={() => setActiveTab('monitor')}
            className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'monitor' ? 'bg-indigo-600 text-white shadow-sm' : 'hover:text-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Monitor Stok
          </button>

          <button
            onClick={() => setActiveTab('konsumsi')}
            className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'konsumsi' ? 'bg-indigo-600 text-white shadow-sm' : 'hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Pola Konsumsi
          </button>

          <button
            onClick={() => setActiveTab('live_hr')}
            className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'live_hr' ? 'bg-indigo-600 text-white shadow-sm' : 'hover:text-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Live Presensi Staf
          </button>

          <button
            onClick={() => setActiveTab('rekap')}
            className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'rekap' ? 'bg-indigo-600 text-white shadow-sm' : 'hover:text-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Download Rekap
          </button>
        </div>

        {/* User Info & Logout */}
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <div className="text-xs font-extrabold text-slate-900 leading-tight">
              {user?.active_staff_name || 'Admin'}
            </div>
            <span className="inline-block text-[10px] font-bold text-indigo-600 uppercase tracking-wider">
              {user?.role || 'ADMIN'}
            </span>
          </div>
          <button
            onClick={handleLogout}
            title="Keluar"
            className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-600 flex items-center justify-center transition-all shadow-sm cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 space-y-6">
        
        {/* TAB 1: LEMBAR PERMINTAAN BELANJA */}
        {activeTab === 'orders' && (
          <div className="space-y-5">
            <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm shadow-slate-200/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
              <div>
                <h2 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-indigo-600" />
                  Lembar Permintaan Belanja & Pengadaan
                </h2>
                <p className="text-xs font-medium text-slate-400">
                  Daftar kebutuhan bahan cabang yang siap diunduh (Excel/CSV) atau dicetak per vendor.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                <div className="relative">
                  <Calendar className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={orderFilterDate}
                    onChange={(e) => setOrderFilterDate(e.target.value)}
                    className="pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                    title="Tanggal Belanja"
                  />
                </div>

                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={selectedLoc}
                    onChange={(e) => setSelectedLoc(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                  >
                    <option value="all">Semua Outlet</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={fetchOrdersAndLocations}
                  className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl border border-slate-200 cursor-pointer"
                  title="Segarkan Data"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>

                <button
                  onClick={handlePrintWorksheet}
                  disabled={filteredOrders.length === 0}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                  title="Cetak Lembar Kerja Pasar"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / PDF</span>
                </button>

                <button
                  onClick={handleDownloadOrderCSV}
                  disabled={downloadingOrders || filteredOrders.length === 0}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingOrders ? 'Menyiapkan...' : 'Download (.CSV / Excel)'}</span>
                </button>
              </div>
            </div>

            {/* Statistik Belanja */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
              <div className="p-4 bg-white rounded-2xl border border-slate-100 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Permintaan</span>
                <span className="text-xl font-black text-slate-900 mt-1 block">
                  {orderStats.totalItems} <span className="text-xs font-normal text-slate-400">item barang</span>
                </span>
                <span className="text-[10px] text-slate-400">Kebutuhan tanggal {orderFilterDate}</span>
              </div>

              <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-100">
                <span className="text-[10px] font-bold text-emerald-700 uppercase block flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Sudah Diorder Leader
                </span>
                <span className="text-xl font-black text-emerald-700 mt-1 block">
                  {orderStats.orderedByLeaderCount} <span className="text-xs font-normal text-emerald-600">item</span>
                </span>
                <span className="text-[10px] text-emerald-600 font-medium">Tidak perlu dibelikan Admin</span>
              </div>

              <div className="p-4 bg-orange-50/60 rounded-2xl border border-orange-100">
                <span className="text-[10px] font-bold text-[#ff6f3c] uppercase block flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#ff6f3c]" /> Perlu Dibeli / Diorder Admin
                </span>
                <span className="text-xl font-black text-[#ff6f3c] mt-1 block">
                  {orderStats.needAdminActionCount} <span className="text-xs font-normal text-orange-400">item</span>
                </span>
                <span className="text-[10px] text-orange-500 font-medium">Harus disiapkan Dapur/Pasar</span>
              </div>
            </div>

            {/* Lembar Cetak / PDF Formal */}
            <div className="hidden print:block pb-4 mb-4 border-b-2 border-slate-900">
              <h1 className="text-lg font-black uppercase text-slate-900">
                LEMBAR KERJA PENGADAAN & BELANJA BAKSO IBU
              </h1>
              <div className="text-xs font-bold text-slate-600 flex justify-between mt-1">
                <span>Tanggal Belanja: {orderFilterDate}</span>
                <span>Outlet: {selectedLoc === 'all' ? 'Seluruh Cabang' : locations.find(l => l.id === selectedLoc)?.name}</span>
                <span>Dicetak: {new Date().toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Tabel per Vendor */}
            {loading ? (
              <div className="bg-white p-12 text-center rounded-3xl border border-slate-100 text-xs text-slate-400 font-bold">
                Memuat lembar permintaan belanja...
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bg-white p-12 text-center rounded-3xl border border-dashed border-slate-200 space-y-1">
                <p className="text-xs font-bold text-slate-700">Belum ada permintaan belanja pada tanggal {orderFilterDate}.</p>
                <p className="text-[11px] text-slate-400">Pastikan filter tanggal dan outlet sudah sesuai atau kru sudah menekan tombol kirim order.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {Object.entries(groupedOrdersByVendor).map(([vendorName, items]) => (
                  <div key={vendorName} className="bg-white rounded-3xl border border-slate-100 shadow-2xs overflow-hidden print:border-slate-300 print:shadow-none">
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between print:bg-slate-100">
                      <div className="flex items-center gap-2">
                        <Store className="w-4 h-4 text-indigo-600 print:text-black" />
                        <span className="font-black text-xs uppercase text-slate-800 tracking-wider">
                          {vendorName}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-slate-500">
                        {items.length} item pengadaan
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-[10px] font-black uppercase text-slate-400">
                            <th className="py-2.5 px-4">Nama Barang</th>
                            <th className="py-2.5 px-4">Cabang</th>
                            <th className="py-2.5 px-4 text-right">Jumlah (Qty)</th>
                            <th className="py-2.5 px-4 text-center">Status Pemesanan</th>
                            <th className="py-2.5 px-4">Catatan Outlet</th>
                            <th className="py-2.5 px-4 text-center no-print">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                          {items.map((item) => {
                            const isLeader = item.is_ordered_by_leader || item.status === 'ORDERED_BY_LEADER';
                            return (
                              <tr key={item.id} className="hover:bg-slate-50/50">
                                <td className="py-2.5 px-4 font-bold text-slate-900 uppercase">
                                  {item.item_name}
                                </td>
                                <td className="py-2.5 px-4 text-slate-600">
                                  {item.locations?.name || 'Cabang'}
                                </td>
                                <td className="py-2.5 px-4 text-right font-black text-indigo-700">
                                  {item.quantity} <span className="text-[10px] font-normal text-slate-400">{item.unit}</span>
                                </td>
                                <td className="py-2.5 px-4 text-center">
                                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                                    isLeader 
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                      : 'bg-orange-50 text-orange-600 border border-orange-200'
                                  }`}>
                                    {isLeader ? '✓ Sudah Diorder Leader' : 'Perlu Dibeli Admin'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-slate-500 text-[11px]">
                                  {item.notes ? `"${item.notes}"` : '-'}
                                </td>
                                {/* Tombol Hapus Khusus Admin */}
                                <td className="py-2.5 px-4 text-center no-print">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOrder(item.id, item.item_name)}
                                    disabled={deletingId === item.id}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                                    title="Hapus baris belanja ini"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MONITOR STOK */}
        {activeTab === 'monitor' && (
          <div className="space-y-6">
            <LiveExecutiveSummary />
            <BranchStockMonitor />
          </div>
        )}

        {/* TAB 3: POLA KONSUMSI */}
        {activeTab === 'konsumsi' && (
          <div className="space-y-6">
            <StockUsageAnalytics user={user} />
          </div>
        )}

        {/* TAB 4: LIVE PRESENSI STAF */}
        {activeTab === 'live_hr' && (
          <LiveExecutiveSummary />
        )}

        {/* TAB 5: DOWNLOAD REKAP PEMAKAIAN */}
        {activeTab === 'rekap' && (
          <div className="bg-white rounded-3xl border border-slate-100 p-6 sm:p-8 shadow-sm shadow-slate-200/50 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900 tracking-tight">
                    Download Rekap Pemakaian Bahan Baku
                  </h2>
                  <p className="text-xs font-medium text-slate-400">
                    Ekspor data pemakaian, barang masuk, dan waste ke format Excel / CSV.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 space-y-3">
                <label className="block text-[11px] font-black text-slate-400 uppercase tracking-wider">
                  1. Pilih Rentang Waktu Rekap
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPeriodType('weekly')}
                    className={`py-3 px-4 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      periodType === 'weekly'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    📅 7 Hari (Mingguan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodType('monthly')}
                    className={`py-3 px-4 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      periodType === 'monthly'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    🗓️ 30 Hari (Bulanan)
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 space-y-3">
                <label className="block text-[11px] font-black text-slate-400 uppercase tracking-wider">
                  2. Pilih Cabang Outlet
                </label>
                <div className="relative">
                  <MapPin className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
                  <select
                    value={selectedLoc}
                    onChange={(e) => setSelectedLoc(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                  >
                    <option value="all">Semua Cabang (Laporan Gabungan)</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        Outlet {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={handleDownloadReport}
                disabled={downloadingUsage}
                className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-black rounded-2xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloadingUsage
                    ? 'Sedang Menyiapkan & Mengunduh...'
                    : `Download Rekap Pemakaian (${periodType === 'weekly' ? '7 Hari' : '30 Hari'}) .CSV`}
                </span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}