'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { 
  Crown, 
  LogOut, 
  DollarSign, 
  Calendar, 
  QrCode, 
  Banknote, 
  Activity, 
  RefreshCw, 
  MapPin, 
  TrendingUp, 
  Download,
  ShoppingBag,
  Store,
  Receipt,
  Users,
  Wallet,
  Building2,
  BarChart3,
  AlertTriangle,
  Clock,
  ArrowRight,
  BookOpen,
  PieChart
} from 'lucide-react';
import BranchStockMonitor from '@/components/outlet/components/shared/BranchStockMonitor';
import LiveExecutiveSummary from '@/components/hr/LiveExecutiveSummary';
import StockUsageAnalytics from '@/components/outlet/components/shared/StockUsageAnalytics';
import OperationalKnowledgeBase from '@/components/shared/OperationalKnowledgeBase';
import HqExpensesForm from '@/components/executive/HqExpensesForm';
import BranchPnLReport from '@/components/executive/BranchPnLReport';

interface SettlementRecord {
  id: string;
  location_id: string;
  settlement_date: string;
  shift?: string;
  total_bills?: number;
  opening_cash?: number;
  cash_nominal: number;
  qris_nominal: number;
  online_nominal: number;
  grab_nominal?: number;
  gofood_nominal?: number;
  shopee_nominal?: number;
  expense_nominal?: number;
  expense_notes?: string;
  non_cash_expense_nominal?: number;
  non_cash_expense_category?: string;
  non_cash_expense_notes?: string;
  total_omset: number;
  actual_cash_deposited: number;
  cash_difference: number;
  proof_photo_url: string | null;
  notes: string | null;
  reported_by: string;
  created_at?: string;
  locations?: { name: string };
}

interface ClosingRecord {
  id: string;
  location_id: string;
  closing_date: string;
  item_name: string;
  remaining_stock: number;
  waste_qty: number;
  unit: string;
  reported_by: string;
  photo_url?: string;
  created_at: string;
  locations?: { name: string };
}

export default function ExecutiveOwnerDashboard() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [locations, setLocations] = useState<any[]>([]);
  
  // Tab Navigasi Executive: overview | pnl | hq_expenses | konsumsi | hr | stok | panduan
  const [activeTab, setActiveTab] = useState<'overview' | 'pnl' | 'hq_expenses' | 'konsumsi' | 'hr' | 'stok' | 'panduan'>('overview');
  
  const [filterMode, setFilterMode] = useState<'today' | 'weekly' | 'monthly' | 'custom'>('today');
  const [customDate, setCustomDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [closings, setClosings] = useState<ClosingRecord[]>([]);
  const [attendancesToday, setAttendancesToday] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [downloading, setDownloading] = useState<boolean>(false);

  const DAILY_TARGET_OMSET = 5000000;

  useEffect(() => {
    const sessionStr = localStorage.getItem('baksoibu_active_staff');
    if (sessionStr) {
      try {
        const session = JSON.parse(sessionStr);
        setCurrentUser(session);
        if ((session.role || '').toUpperCase() === 'HR') {
          router.push('/dashboard/hr');
          return;
        }
      } catch (e) {
        console.error(e);
      }
    }
    fetchAllExecutiveData();
  }, [filterMode, customDate, selectedLocation]);

  const fetchAllExecutiveData = async () => {
    setLoading(true);
    try {
      const { data: locs } = await supabase.from('locations').select('*').order('name');
      if (locs) setLocations(locs);

      const today = new Date();
      let startDateStr = today.toISOString().split('T')[0];
      let endDateStr = startDateStr;

      if (filterMode === 'weekly') {
        const past7 = new Date();
        past7.setDate(today.getDate() - 7);
        startDateStr = past7.toISOString().split('T')[0];
      } else if (filterMode === 'monthly') {
        const past30 = new Date();
        past30.setDate(today.getDate() - 30);
        startDateStr = past30.toISOString().split('T')[0];
      } else if (filterMode === 'custom') {
        startDateStr = customDate;
        endDateStr = customDate;
      }

      let sQuery = supabase
        .from('cash_settlements')
        .select('*, locations(name)')
        .gte('settlement_date', startDateStr)
        .lte('settlement_date', endDateStr)
        .order('settlement_date', { ascending: false });

      if (selectedLocation !== 'all') {
        sQuery = sQuery.eq('location_id', selectedLocation);
      }
      const { data: sData } = await sQuery;
      if (sData) setSettlements(sData);

      let cQuery = supabase
        .from('daily_closings')
        .select('*, locations(name)')
        .gte('closing_date', startDateStr)
        .lte('closing_date', endDateStr);

      if (selectedLocation !== 'all') {
        cQuery = cQuery.eq('location_id', selectedLocation);
      }
      const { data: cData } = await cQuery;
      if (cData) setClosings(cData);

      const todayWita = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
      const { data: attData } = await supabase
        .from('staff_attendances')
        .select('id, staff_name, location_id, role, check_in_time, status')
        .eq('attendance_date', todayWita);

      if (attData) setAttendancesToday(attData);

    } catch (err) {
      console.error('Gagal mengambil data Owner Dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('baksoibu_active_staff');
    router.push('/login');
  };

  const kpi = useMemo(() => {
    const totalOmset = settlements.reduce((acc, curr) => acc + Number(curr.total_omset || 0), 0);
    const totalBills = settlements.reduce((acc, curr) => acc + Number(curr.total_bills || 0), 0);
    const aov = totalBills > 0 ? Math.round(totalOmset / totalBills) : 0;
    
    const totalCashIn = settlements.reduce((acc, curr) => acc + Number(curr.cash_nominal || 0), 0);
    const totalExpense = settlements.reduce((acc, curr) => acc + Number(curr.expense_nominal || 0), 0);
    const totalNonCashExpense = settlements.reduce((acc, curr) => acc + Number(curr.non_cash_expense_nominal || 0), 0);
    const totalAllExpense = totalExpense + totalNonCashExpense;
    
    const estimatedNetProfit = totalOmset - totalAllExpense;
    const netCashFlow = totalCashIn - totalExpense;

    const totalCashDiff = settlements.reduce((acc, curr) => acc + Number(curr.cash_difference || 0), 0);
    const totalWasteUnits = closings.reduce((acc, curr) => acc + Number(curr.waste_qty || 0), 0);

    const targetBase = filterMode === 'weekly' ? DAILY_TARGET_OMSET * 7 : filterMode === 'monthly' ? DAILY_TARGET_OMSET * 30 : DAILY_TARGET_OMSET;
    const targetPercent = Math.min(Math.round((totalOmset / targetBase) * 100), 100);

    return {
      totalOmset,
      totalBills,
      aov,
      totalCashIn,
      totalExpense,
      totalNonCashExpense,
      totalAllExpense,
      estimatedNetProfit,
      netCashFlow,
      totalCashDiff,
      totalWasteUnits,
      targetPercent,
      targetBase
    };
  }, [settlements, closings, filterMode]);

  const paymentBreakdown = useMemo(() => {
    const cash = settlements.reduce((acc, curr) => acc + Number(curr.cash_nominal || 0), 0);
    const qris = settlements.reduce((acc, curr) => acc + Number(curr.qris_nominal || 0), 0);
    const grab = settlements.reduce((acc, curr) => acc + Number(curr.grab_nominal || 0), 0);
    const gofood = settlements.reduce((acc, curr) => acc + Number(curr.gofood_nominal || 0), 0);
    const shopee = settlements.reduce((acc, curr) => acc + Number(curr.shopee_nominal || 0), 0);
    return { cash, qris, grab, gofood, shopee };
  }, [settlements]);

  const outletComparison = useMemo(() => {
    const compMap: Record<string, { 
      name: string; 
      omset: number; 
      bills: number; 
      cashDiff: number; 
      wasteCount: number; 
      cashExpense: number;
      nonCashExpense: number;
    }> = {};
    
    settlements.forEach((s) => {
      const locName = s.locations?.name || 'Cabang';
      if (!compMap[locName]) {
        compMap[locName] = { 
          name: locName, 
          omset: 0, 
          bills: 0, 
          cashDiff: 0, 
          wasteCount: 0, 
          cashExpense: 0,
          nonCashExpense: 0 
        };
      }
      compMap[locName].omset += Number(s.total_omset || 0);
      compMap[locName].bills += Number(s.total_bills || 0);
      compMap[locName].cashDiff += Number(s.cash_difference || 0);
      compMap[locName].cashExpense += Number(s.expense_nominal || 0);
      compMap[locName].nonCashExpense += Number(s.non_cash_expense_nominal || 0);
    });

    closings.forEach((c) => {
      const locName = c.locations?.name || 'Cabang';
      if (compMap[locName]) {
        compMap[locName].wasteCount += Number(c.waste_qty || 0);
      }
    });

    return Object.values(compMap);
  }, [settlements, closings]);

  const storePulse = useMemo(() => {
    return locations.map((loc) => {
      const staffInLoc = attendancesToday.filter((a) => a.location_id === loc.id);
      const leader = staffInLoc.find((a) => (a.role || '').toUpperCase().includes('LEADER'));
      const isOpen = staffInLoc.length > 0;
      return {
        id: loc.id,
        name: loc.name,
        isOpen,
        staffCount: staffInLoc.length,
        leaderName: leader ? leader.staff_name : (isOpen ? 'Kru Bertugas' : 'Belum Check-In'),
        earliestCheckIn: staffInLoc.length > 0 ? staffInLoc[0].check_in_time : null
      };
    });
  }, [locations, attendancesToday]);

  const expenseLogs = useMemo(() => {
    return settlements
      .filter((s) => Number(s.expense_nominal || 0) > 0)
      .map((s) => ({
        id: s.id,
        date: s.settlement_date,
        outlet: s.locations?.name || 'Cabang',
        shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
        cashier: s.reported_by || 'Kasir',
        nominal: Number(s.expense_nominal || 0),
        notes: s.expense_notes || 'Tanpa catatan'
      }));
  }, [settlements]);

  const nonCashExpenseLogs = useMemo(() => {
    const list: any[] = [];
    settlements.forEach((s) => {
      if (Number(s.non_cash_expense_nominal || 0) > 0) {
        if (s.non_cash_expense_notes && s.non_cash_expense_notes.startsWith('[')) {
          try {
            const parsed = JSON.parse(s.non_cash_expense_notes);
            parsed.forEach((item: any, idx: number) => {
              list.push({
                id: `${s.id}-${idx}`,
                date: s.settlement_date,
                outlet: s.locations?.name || 'Cabang',
                shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
                cashier: s.reported_by || 'Kasir',
                category: item.category || 'RUMAH_PRODUKSI',
                nominal: Number(item.nominal || 0),
                notes: item.notes || '-'
              });
            });
          } catch {
            list.push({
              id: s.id,
              date: s.settlement_date,
              outlet: s.locations?.name || 'Cabang',
              shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
              cashier: s.reported_by || 'Kasir',
              category: s.non_cash_expense_category || 'RUMAH_PRODUKSI',
              nominal: Number(s.non_cash_expense_nominal || 0),
              notes: s.non_cash_expense_notes || '-'
            });
          }
        } else {
          list.push({
            id: s.id,
            date: s.settlement_date,
            outlet: s.locations?.name || 'Cabang',
            shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
            cashier: s.reported_by || 'Kasir',
            category: s.non_cash_expense_category || 'RUMAH_PRODUKSI',
            nominal: Number(s.non_cash_expense_nominal || 0),
            notes: s.non_cash_expense_notes || '-'
          });
        }
      }
    });
    return list;
  }, [settlements]);

  const handleDownloadReport = () => {
    setDownloading(true);
    try {
      if (settlements.length === 0) {
        alert('Tidak ada data pada periode ini untuk diunduh.');
        return;
      }
      const headers = [
        'Tanggal', 'Outlet', 'Shift', 'Pelapor', 'Modal Kas', 
        'Tunai', 'QRIS', 'Grab', 'GoFood', 'Shopee', 
        'Pengeluaran Kasir', 'Catatan Kasir', 'Beban Non-Kasir',
        'Total Omset', 'Total Bill', 'Fisik Laci', 'Selisih'
      ];
      
      const rows = settlements.map((s) => [
        `"${s.settlement_date}"`,
        `"${s.locations?.name || 'Outlet'}"`,
        `"${s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1'}"`,
        `"${s.reported_by || '-'}"`,
        Number(s.opening_cash || 0),
        Number(s.cash_nominal || 0),
        Number(s.qris_nominal || 0),
        Number(s.grab_nominal || 0),
        Number(s.gofood_nominal || 0),
        Number(s.shopee_nominal || 0),
        Number(s.expense_nominal || 0),
        `"${(s.expense_notes || '').replace(/"/g, '""')}"`,
        Number(s.non_cash_expense_nominal || 0),
        Number(s.total_omset || 0),
        Number(s.total_bills || 0),
        Number(s.actual_cash_deposited || 0),
        Number(s.cash_difference || 0)
      ].join(';'));

      const csvContent = [headers.join(';'), ...rows].join('\r\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Executive_Report_BaksoIbu_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fd] text-slate-800 font-sans flex flex-col">
      {/* Top Header */}
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#ff6f3c] to-orange-500 text-white flex items-center justify-center shadow-md shadow-orange-500/20">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black tracking-tight text-slate-900 leading-none">
              Bakso Ibu Executive Control
            </h1>
            <p className="text-[11px] font-semibold text-slate-400 mt-1">
              Pusat Kendali Bisnis, Finansial & Pemantauan Operasional
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* TAB BAR UTAMA EXECUTIVE LENGKAP */}
          <div className="flex bg-white p-1 rounded-2xl border border-slate-200/80 shadow-xs text-xs font-bold overflow-x-auto">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'overview' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              Executive KPI
            </button>

            {/* TAB BARU 1: LAPORAN PnL EKSEKUTIF */}
            <button
              onClick={() => setActiveTab('pnl')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'pnl' ? 'bg-emerald-600 text-white shadow-xs' : 'text-emerald-700 hover:text-emerald-900 bg-emerald-50/50'
              }`}
            >
              <PieChart className="w-3.5 h-3.5" />
              Laporan PnL
            </button>

            {/* TAB BARU 2: BEBAN HQ & UTILITAS NON-KASIR */}
            <button
              onClick={() => setActiveTab('hq_expenses')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'hq_expenses' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Beban HQ & Utilitas
            </button>

            <button
              onClick={() => setActiveTab('konsumsi')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'konsumsi' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Pola Konsumsi
            </button>

            <button
              onClick={() => setActiveTab('hr')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'hr' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Live Presensi Tim
            </button>

            <button
              onClick={() => setActiveTab('stok')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'stok' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Monitor Stok
            </button>

            <button
              onClick={() => setActiveTab('panduan')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'panduan' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Buku Panduan & SOP
            </button>
          </div>

          <button
            onClick={handleLogout}
            title="Keluar"
            className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-600 flex items-center justify-center transition-all shadow-xs"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-6">
        
        {/* TAB: LAPORAN PnL BULANAN */}
        {activeTab === 'pnl' && (
          <div>
            <BranchPnLReport />
          </div>
        )}

        {/* TAB: BEBAN HQ & UTILITAS NON-KASIR */}
        {activeTab === 'hq_expenses' && (
          <div>
            <HqExpensesForm />
          </div>
        )}

        {/* TAB: KNOWLEDGE BASE / JOB DESK & SOP */}
        {activeTab === 'panduan' && (
          <div>
            <OperationalKnowledgeBase 
              userRole={currentUser?.role || 'OWNER'} 
              userName={currentUser?.active_staff_name || 'Owner'} 
            />
          </div>
        )}

        {/* TAB: POLA KONSUMSI */}
        {activeTab === 'konsumsi' && (
          <div>
            <StockUsageAnalytics user={currentUser} />
          </div>
        )}

        {/* TAB: MONITOR STOK */}
        {activeTab === 'stok' && (
          <div>
            <BranchStockMonitor />
          </div>
        )}

        {/* TAB: LIVE PRESENSI HR */}
        {activeTab === 'hr' && (
          <div className="space-y-6">
            <LiveExecutiveSummary />
          </div>
        )}

        {/* TAB: OVERVIEW UTAMA */}
        {activeTab === 'overview' && (
          <div className="space-y-6">

            {/* Filter Bar Finansial */}
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-100 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1 rounded-2xl border border-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setFilterMode('today')}
                  className={`px-3 py-1.5 rounded-xl transition-all ${
                    filterMode === 'today' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('weekly')}
                  className={`px-3 py-1.5 rounded-xl transition-all ${
                    filterMode === 'weekly' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  7 Hari
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('monthly')}
                  className={`px-3 py-1.5 rounded-xl transition-all ${
                    filterMode === 'monthly' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  30 Hari
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('custom')}
                  className={`px-3 py-1.5 rounded-xl transition-all ${
                    filterMode === 'custom' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Pilih Tanggal
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                {filterMode === 'custom' && (
                  <div className="relative">
                    <Calendar className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="date"
                      'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { 
  Crown, 
  LogOut, 
  DollarSign, 
  Calendar, 
  QrCode, 
  Banknote, 
  Activity, 
  RefreshCw, 
  MapPin, 
  TrendingUp, 
  Download,
  ShoppingBag,
  Store,
  Receipt,
  Users,
  Wallet,
  Building2,
  BarChart3,
  AlertTriangle,
  Clock,
  ArrowRight,
  BookOpen,
  PieChart
} from 'lucide-react';
import BranchStockMonitor from '@/components/outlet/components/shared/BranchStockMonitor';
import LiveExecutiveSummary from '@/components/hr/LiveExecutiveSummary';
import StockUsageAnalytics from '@/components/outlet/components/shared/StockUsageAnalytics';
import OperationalKnowledgeBase from '@/components/shared/OperationalKnowledgeBase';
import HqExpensesForm from '@/components/executive/HqExpensesForm';
import BranchPnLReport from '@/components/executive/BranchPnLReport';

interface SettlementRecord {
  id: string;
  location_id: string;
  settlement_date: string;
  shift?: string;
  total_bills?: number;
  opening_cash?: number;
  cash_nominal: number;
  qris_nominal: number;
  online_nominal: number;
  grab_nominal?: number;
  gofood_nominal?: number;
  shopee_nominal?: number;
  expense_nominal?: number;
  expense_notes?: string;
  non_cash_expense_nominal?: number;
  non_cash_expense_category?: string;
  non_cash_expense_notes?: string;
  total_omset: number;
  actual_cash_deposited: number;
  cash_difference: number;
  proof_photo_url: string | null;
  notes: string | null;
  reported_by: string;
  created_at?: string;
  locations?: { name: string };
}

interface ClosingRecord {
  id: string;
  location_id: string;
  closing_date: string;
  item_name: string;
  remaining_stock: number;
  waste_qty: number;
  unit: string;
  reported_by: string;
  photo_url?: string;
  created_at: string;
  locations?: { name: string };
}

export default function ExecutiveOwnerDashboard() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [locations, setLocations] = useState<any[]>([]);
  
  // Tab Navigasi Executive: overview | pnl | hq_expenses | konsumsi | hr | stok | panduan
  const [activeTab, setActiveTab] = useState<'overview' | 'pnl' | 'hq_expenses' | 'konsumsi' | 'hr' | 'stok' | 'panduan'>('overview');
  
  const [filterMode, setFilterMode] = useState<'today' | 'weekly' | 'monthly' | 'custom'>('today');
  const [customDate, setCustomDate] = useState<string>(() => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
  });
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [closings, setClosings] = useState<ClosingRecord[]>([]);
  const [attendancesToday, setAttendancesToday] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [downloading, setDownloading] = useState<boolean>(false);

  const DAILY_TARGET_OMSET = 5000000;

  useEffect(() => {
    const sessionStr = localStorage.getItem('baksoibu_active_staff');
    if (sessionStr) {
      try {
        const session = JSON.parse(sessionStr);
        setCurrentUser(session);
        if ((session.role || '').toUpperCase() === 'HR') {
          router.push('/dashboard/hr');
          return;
        }
      } catch (e) {
        console.error(e);
      }
    }
    fetchAllExecutiveData();
  }, [filterMode, customDate, selectedLocation]);

  const fetchAllExecutiveData = async () => {
    setLoading(true);
    try {
      const { data: locs } = await supabase.from('locations').select('*').order('name');
      if (locs) setLocations(locs);

      const locNameMap: Record<string, string> = {};
      (locs || []).forEach((l) => {
        locNameMap[String(l.id)] = l.name;
      });

      const { data: masterItems } = await supabase.from('items').select('id, name, uom');
      const itemMap: Record<string, { name: string; uom: string }> = {};
      (masterItems || []).forEach((it) => {
        itemMap[it.id] = { name: it.name, uom: it.uom };
      });

      const today = new Date();
      let startDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(today);
      let endDateStr = startDateStr;

      if (filterMode === 'weekly') {
        const past7 = new Date();
        past7.setDate(today.getDate() - 7);
        startDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(past7);
      } else if (filterMode === 'monthly') {
        const past30 = new Date();
        past30.setDate(today.getDate() - 30);
        startDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(past30);
      } else if (filterMode === 'custom') {
        startDateStr = customDate;
        endDateStr = customDate;
      }

      let sQuery = supabase
        .from('cash_settlements')
        .select('*, locations(name)')
        .gte('settlement_date', startDateStr)
        .lte('settlement_date', endDateStr)
        .order('settlement_date', { ascending: false });

      if (selectedLocation !== 'all') {
        sQuery = sQuery.eq('location_id', selectedLocation);
      }
      const { data: sData } = await sQuery;
      if (sData) setSettlements(sData);

      // Ambil data closing dari skema baru: daily_closings (header) + daily_closing_items (detail)
      let cHeaderQuery = supabase
        .from('daily_closings')
        .select('id, location_id, closing_date, created_at')
        .gte('closing_date', startDateStr)
        .lte('closing_date', endDateStr);

      if (selectedLocation !== 'all') {
        cHeaderQuery = cHeaderQuery.eq('location_id', selectedLocation);
      }
      const { data: cHeaders } = await cHeaderQuery;

      const headerMap: Record<string, { location_id: string; closing_date: string; created_at?: string }> = {};
      (cHeaders || []).forEach((h) => {
        headerMap[h.id] = {
          location_id: String(h.location_id),
          closing_date: h.closing_date,
          created_at: h.created_at,
        };
      });

      const headerIds = Object.keys(headerMap);
      if (headerIds.length > 0) {
        const { data: cDetails } = await supabase
          .from('daily_closing_items')
          .select('id, closing_id, item_id, closing_actual_qty, waste_qty')
          .in('closing_id', headerIds);

        const mappedClosings: ClosingRecord[] = (cDetails || []).map((d) => {
          const hdr = headerMap[d.closing_id];
          const meta = itemMap[d.item_id];
          const locId = hdr?.location_id || '';
          return {
            id: d.id,
            location_id: locId,
            closing_date: hdr?.closing_date || '',
            item_name: meta?.name || 'Item',
            remaining_stock: Number(d.closing_actual_qty || 0),
            waste_qty: Number(d.waste_qty || 0),
            unit: meta?.uom || 'Pcs',
            reported_by: 'Crew Closing',
            created_at: hdr?.created_at || '',
            locations: { name: locNameMap[locId] || 'Cabang' },
          };
        });
        setClosings(mappedClosings);
      } else {
        setClosings([]);
      }

      const todayWita = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
      const { data: attData } = await supabase
        .from('staff_attendances')
        .select('id, staff_name, location_id, role, check_in_time, status')
        .eq('attendance_date', todayWita);

      if (attData) setAttendancesToday(attData);

    } catch (err) {
      console.error('Gagal mengambil data Owner Dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('baksoibu_active_staff');
    router.push('/login');
  };

  const kpi = useMemo(() => {
    const totalOmset = settlements.reduce((acc, curr) => acc + Number(curr.total_omset || 0), 0);
    const totalBills = settlements.reduce((acc, curr) => acc + Number(curr.total_bills || 0), 0);
    const aov = totalBills > 0 ? Math.round(totalOmset / totalBills) : 0;
    
    const totalCashIn = settlements.reduce((acc, curr) => acc + Number(curr.cash_nominal || 0), 0);
    const totalExpense = settlements.reduce((acc, curr) => acc + Number(curr.expense_nominal || 0), 0);
    const totalNonCashExpense = settlements.reduce((acc, curr) => acc + Number(curr.non_cash_expense_nominal || 0), 0);
    const totalAllExpense = totalExpense + totalNonCashExpense;
    
    const estimatedNetProfit = totalOmset - totalAllExpense;
    const netCashFlow = totalCashIn - totalExpense;

    const totalCashDiff = settlements.reduce((acc, curr) => acc + Number(curr.cash_difference || 0), 0);
    const totalWasteUnits = Math.round(
      closings.reduce((acc, curr) => acc + Number(curr.waste_qty || 0), 0) * 10
    ) / 10;

    const targetBase = filterMode === 'weekly' ? DAILY_TARGET_OMSET * 7 : filterMode === 'monthly' ? DAILY_TARGET_OMSET * 30 : DAILY_TARGET_OMSET;
    const targetPercent = Math.min(Math.round((totalOmset / targetBase) * 100), 100);

    return {
      totalOmset,
      totalBills,
      aov,
      totalCashIn,
      totalExpense,
      totalNonCashExpense,
      totalAllExpense,
      estimatedNetProfit,
      netCashFlow,
      totalCashDiff,
      totalWasteUnits,
      targetPercent,
      targetBase
    };
  }, [settlements, closings, filterMode]);

  const paymentBreakdown = useMemo(() => {
    const cash = settlements.reduce((acc, curr) => acc + Number(curr.cash_nominal || 0), 0);
    const qris = settlements.reduce((acc, curr) => acc + Number(curr.qris_nominal || 0), 0);
    const grab = settlements.reduce((acc, curr) => acc + Number(curr.grab_nominal || 0), 0);
    const gofood = settlements.reduce((acc, curr) => acc + Number(curr.gofood_nominal || 0), 0);
    const shopee = settlements.reduce((acc, curr) => acc + Number(curr.shopee_nominal || 0), 0);
    return { cash, qris, grab, gofood, shopee };
  }, [settlements]);

  const outletComparison = useMemo(() => {
    const compMap: Record<string, { 
      name: string; 
      omset: number; 
      bills: number; 
      cashDiff: number; 
      wasteCount: number; 
      cashExpense: number;
      nonCashExpense: number;
    }> = {};
    
    settlements.forEach((s) => {
      const locName = s.locations?.name || 'Cabang';
      if (!compMap[locName]) {
        compMap[locName] = { 
          name: locName, 
          omset: 0, 
          bills: 0, 
          cashDiff: 0, 
          wasteCount: 0, 
          cashExpense: 0,
          nonCashExpense: 0 
        };
      }
      compMap[locName].omset += Number(s.total_omset || 0);
      compMap[locName].bills += Number(s.total_bills || 0);
      compMap[locName].cashDiff += Number(s.cash_difference || 0);
      compMap[locName].cashExpense += Number(s.expense_nominal || 0);
      compMap[locName].nonCashExpense += Number(s.non_cash_expense_nominal || 0);
    });

    closings.forEach((c) => {
      const locName = c.locations?.name || 'Cabang';
      if (compMap[locName]) {
        compMap[locName].wasteCount = Math.round(
          (compMap[locName].wasteCount + Number(c.waste_qty || 0)) * 10
        ) / 10;
      }
    });

    return Object.values(compMap);
  }, [settlements, closings]);

  const storePulse = useMemo(() => {
    return locations.map((loc) => {
      const staffInLoc = attendancesToday.filter((a) => a.location_id === loc.id);
      const leader = staffInLoc.find((a) => (a.role || '').toUpperCase().includes('LEADER'));
      const isOpen = staffInLoc.length > 0;
      return {
        id: loc.id,
        name: loc.name,
        isOpen,
        staffCount: staffInLoc.length,
        leaderName: leader ? leader.staff_name : (isOpen ? 'Kru Bertugas' : 'Belum Check-In'),
        earliestCheckIn: staffInLoc.length > 0 ? staffInLoc[0].check_in_time : null
      };
    });
  }, [locations, attendancesToday]);

  const expenseLogs = useMemo(() => {
    return settlements
      .filter((s) => Number(s.expense_nominal || 0) > 0)
      .map((s) => ({
        id: s.id,
        date: s.settlement_date,
        outlet: s.locations?.name || 'Cabang',
        shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
        cashier: s.reported_by || 'Kasir',
        nominal: Number(s.expense_nominal || 0),
        notes: s.expense_notes || 'Tanpa catatan'
      }));
  }, [settlements]);

  const nonCashExpenseLogs = useMemo(() => {
    const list: any[] = [];
    settlements.forEach((s) => {
      if (Number(s.non_cash_expense_nominal || 0) > 0) {
        if (s.non_cash_expense_notes && s.non_cash_expense_notes.startsWith('[')) {
          try {
            const parsed = JSON.parse(s.non_cash_expense_notes);
            parsed.forEach((item: any, idx: number) => {
              list.push({
                id: `${s.id}-${idx}`,
                date: s.settlement_date,
                outlet: s.locations?.name || 'Cabang',
                shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
                cashier: s.reported_by || 'Kasir',
                category: item.category || 'RUMAH_PRODUKSI',
                nominal: Number(item.nominal || 0),
                notes: item.notes || '-'
              });
            });
          } catch {
            list.push({
              id: s.id,
              date: s.settlement_date,
              outlet: s.locations?.name || 'Cabang',
              shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
              cashier: s.reported_by || 'Kasir',
              category: s.non_cash_expense_category || 'RUMAH_PRODUKSI',
              nominal: Number(s.non_cash_expense_nominal || 0),
              notes: s.non_cash_expense_notes || '-'
            });
          }
        } else {
          list.push({
            id: s.id,
            date: s.settlement_date,
            outlet: s.locations?.name || 'Cabang',
            shift: s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1',
            cashier: s.reported_by || 'Kasir',
            category: s.non_cash_expense_category || 'RUMAH_PRODUKSI',
            nominal: Number(s.non_cash_expense_nominal || 0),
            notes: s.non_cash_expense_notes || '-'
          });
        }
      }
    });
    return list;
  }, [settlements]);

  const handleDownloadReport = () => {
    setDownloading(true);
    try {
      if (settlements.length === 0) {
        alert('Tidak ada data pada periode ini untuk diunduh.');
        return;
      }
      const headers = [
        'Tanggal', 'Outlet', 'Shift', 'Pelapor', 'Modal Kas', 
        'Tunai', 'QRIS', 'Grab', 'GoFood', 'Shopee', 
        'Pengeluaran Kasir', 'Catatan Kasir', 'Beban Non-Kasir',
        'Total Omset', 'Total Bill', 'Fisik Laci', 'Selisih'
      ];
      
      const rows = settlements.map((s) => [
        `"${s.settlement_date}"`,
        `"${s.locations?.name || 'Outlet'}"`,
        `"${s.shift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1'}"`,
        `"${s.reported_by || '-'}"`,
        Number(s.opening_cash || 0),
        Number(s.cash_nominal || 0),
        Number(s.qris_nominal || 0),
        Number(s.grab_nominal || 0),
        Number(s.gofood_nominal || 0),
        Number(s.shopee_nominal || 0),
        Number(s.expense_nominal || 0),
        `"${(s.expense_notes || '').replace(/"/g, '""')}"`,
        Number(s.non_cash_expense_nominal || 0),
        Number(s.total_omset || 0),
        Number(s.total_bills || 0),
        Number(s.actual_cash_deposited || 0),
        Number(s.cash_difference || 0)
      ].join(';'));

      const csvContent = 'sep=;\r\n' + [headers.join(';'), ...rows].join('\r\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Executive_Report_BaksoIbu_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fd] text-slate-800 font-sans flex flex-col">
      {/* Top Header */}
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#ff6f3c] to-orange-500 text-white flex items-center justify-center shadow-md shadow-orange-500/20">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black tracking-tight text-slate-900 leading-none">
              Bakso Ibu Executive Control
            </h1>
            <p className="text-[11px] font-semibold text-slate-400 mt-1">
              Pusat Kendali Bisnis, Finansial & Pemantauan Operasional
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* TAB BAR UTAMA EXECUTIVE LENGKAP */}
          <div className="flex bg-white p-1 rounded-2xl border border-slate-200/80 shadow-xs text-xs font-bold overflow-x-auto">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'overview' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              Executive KPI
            </button>

            {/* TAB BARU 1: LAPORAN PnL EKSEKUTIF */}
            <button
              onClick={() => setActiveTab('pnl')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'pnl' ? 'bg-emerald-600 text-white shadow-xs' : 'text-emerald-700 hover:text-emerald-900 bg-emerald-50/50'
              }`}
            >
              <PieChart className="w-3.5 h-3.5" />
              Laporan PnL
            </button>

            {/* TAB BARU 2: BEBAN HQ & UTILITAS NON-KASIR */}
            <button
              onClick={() => setActiveTab('hq_expenses')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'hq_expenses' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Beban HQ & Utilitas
            </button>

            <button
              onClick={() => setActiveTab('konsumsi')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'konsumsi' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Pola Konsumsi
            </button>

            <button
              onClick={() => setActiveTab('hr')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'hr' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Live Presensi Tim
            </button>

            <button
              onClick={() => setActiveTab('stok')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'stok' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Monitor Stok
            </button>

            <button
              onClick={() => setActiveTab('panduan')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'panduan' ? 'bg-[#ff6f3c] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Buku Panduan & SOP
            </button>
          </div>

          <button
            onClick={handleLogout}
            title="Keluar"
            className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-600 flex items-center justify-center transition-all shadow-xs cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-6">
        
        {/* TAB: LAPORAN PnL BULANAN */}
        {activeTab === 'pnl' && (
          <div>
            <BranchPnLReport />
          </div>
        )}

        {/* TAB: BEBAN HQ & UTILITAS NON-KASIR */}
        {activeTab === 'hq_expenses' && (
          <div>
            <HqExpensesForm />
          </div>
        )}

        {/* TAB: KNOWLEDGE BASE / JOB DESK & SOP */}
        {activeTab === 'panduan' && (
          <div>
            <OperationalKnowledgeBase 
              userRole={currentUser?.role || 'OWNER'} 
              userName={currentUser?.active_staff_name || 'Owner'} 
            />
          </div>
        )}

        {/* TAB: POLA KONSUMSI */}
        {activeTab === 'konsumsi' && (
          <div>
            <StockUsageAnalytics user={currentUser} />
          </div>
        )}

        {/* TAB: MONITOR STOK */}
        {activeTab === 'stok' && (
          <div>
            <BranchStockMonitor />
          </div>
        )}

        {/* TAB: LIVE PRESENSI HR */}
        {activeTab === 'hr' && (
          <div className="space-y-6">
            <LiveExecutiveSummary />
          </div>
        )}

        {/* TAB: OVERVIEW UTAMA */}
        {activeTab === 'overview' && (
          <div className="space-y-6">

            {/* Filter Bar Finansial */}
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-100 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1 rounded-2xl border border-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setFilterMode('today')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    filterMode === 'today' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('weekly')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    filterMode === 'weekly' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  7 Hari
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('monthly')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    filterMode === 'monthly' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  30 Hari
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('custom')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    filterMode === 'custom' ? 'bg-white text-[#ff6f3c] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Pilih Tanggal
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                {filterMode === 'custom' && (
                  <div className="relative">
                    <Calendar className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                    />
                  </div>
                )}

                <div className="relative flex-1 md:w-44">
                  <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={selectedLocation}
                    onChange={(e) => setSelectedLocation(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                  >
                    <option value="all">Semua Cabang</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={fetchAllExecutiveData}
                  className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl border border-slate-100 transition-colors cursor-pointer"
                  title="Segarkan Data"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>

                <button
                  onClick={handleDownloadReport}
                  disabled={downloading || settlements.length === 0}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloading ? '...' : 'Export CSV'}</span>
                </button>
              </div>
            </div>

            {/* Scorecard Profit & Omset Riil */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-gradient-to-br from-indigo-900 to-slate-900 text-white p-5 rounded-3xl shadow-sm relative overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300 block">
                      Estimasi Laba Bersih Kas
                    </span>
                    <h3 className="text-2xl font-black mt-1">
                      Rp {kpi.estimatedNetProfit.toLocaleString('id-ID')}
                    </h3>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-emerald-400">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-white/10 flex justify-between items-center text-[11px] text-slate-300">
                  <span>Omset: Rp {kpi.totalOmset.toLocaleString('id-ID')}</span>
                  <span className="text-rose-400 font-bold">-Rp {kpi.totalAllExpense.toLocaleString('id-ID')}</span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Pencapaian Target Omset
                    </span>
                    <h3 className="text-2xl font-black text-slate-900 mt-1">
                      {kpi.targetPercent}%
                    </h3>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-orange-50 text-[#ff6f3c]">
                    Target: Rp {(kpi.targetBase / 1000000).toFixed(1)}Jt
                  </span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-3">
                  <div 
                    className="bg-gradient-to-r from-orange-500 to-[#ff6f3c] h-full rounded-full transition-all duration-500" 
                    style={{ width: `${kpi.targetPercent}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 font-medium block mt-1.5">
                  Rp {kpi.totalOmset.toLocaleString('id-ID')} terkumpul
                </span>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Average Basket Size (AOV)
                    </span>
                    <h3 className="text-2xl font-black text-slate-900 mt-1">
                      Rp {kpi.aov.toLocaleString('id-ID')}
                    </h3>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-slate-50 flex items-center justify-center text-slate-600">
                    <Receipt className="w-4 h-4" />
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-slate-400 mt-3 block">
                  Dari total <b className="text-slate-800">{kpi.totalBills} Struk</b> penjualan
                </span>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Uang Tunai Fisik Laci
                    </span>
                    <h3 className="text-2xl font-black text-emerald-700 mt-1">
                      Rp {kpi.netCashFlow.toLocaleString('id-ID')}
                    </h3>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                    <Banknote className="w-4 h-4" />
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-slate-400 mt-3 block">
                  Wajib disetor/diamankan dari kasir
                </span>
              </div>
            </div>

            {/* Audit Kebocoran & Store Readiness */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    <h3 className="text-xs font-black uppercase text-slate-800">
                      Audit Kebocoran & Early Warning System
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">Kontrol Disiplin Kasir</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className={`p-4 rounded-2xl border ${
                    kpi.totalCashDiff < 0 
                      ? 'bg-rose-50/60 border-rose-200 text-rose-900' 
                      : 'bg-emerald-50/50 border-emerald-100 text-emerald-900'
                  }`}>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider block opacity-75">
                      Selisih Kas Laci
                    </span>
                    <p className="text-lg font-black mt-1">
                      {kpi.totalCashDiff < 0 
                        ? `-Rp ${Math.abs(kpi.totalCashDiff).toLocaleString('id-ID')}` 
                        : (kpi.totalCashDiff === 0 ? 'Klop (Rp 0)' : `+Rp ${kpi.totalCashDiff.toLocaleString('id-ID')}`)}
                    </p>
                    <span className="text-[10px] font-bold mt-1 block">
                      {kpi.totalCashDiff < 0 ? '⚠️ Kas fisik tekor dari sistem' : '✅ Uang kas fisik akurat'}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-slate-800">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider block text-slate-400">
                      Pengeluaran Kas Laci
                    </span>
                    <p className="text-lg font-black text-rose-600 mt-1">
                      Rp {kpi.totalExpense.toLocaleString('id-ID')}
                    </p>
                    <span className="text-[10px] text-slate-400 font-bold mt-1 block">
                      {expenseLogs.length} nota kas kecil
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-slate-800">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider block text-slate-400">
                      Beban Vendor / RP
                    </span>
                    <p className="text-lg font-black text-indigo-700 mt-1">
                      Rp {kpi.totalNonCashExpense.toLocaleString('id-ID')}
                    </p>
                    <span className="text-[10px] text-slate-400 font-bold mt-1 block">
                      {nonCashExpenseLogs.length} tagihan tercatat • Waste: {kpi.totalWasteUnits} unit
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-600" />
                      <h3 className="text-xs font-black uppercase text-slate-800">
                        Kesiapan Outlet Hari Ini
                      </h3>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Live
                    </span>
                  </div>

                  <div className="space-y-2.5 mt-3">
                    {storePulse.map((s) => (
                      <div key={s.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-xs text-slate-800">Outlet {s.name}</span>
                            {s.isOpen ? (
                              <span className="text-[9px] font-black bg-emerald-100 text-emerald-700 px-1.5 py-0.2 rounded-full">
                                Buka
                              </span>
                            ) : (
                              <span className="text-[9px] font-black bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded-full">
                                Belum Aktif
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">
                            PIC: {s.leaderName}
                          </span>
                        </div>
                        <span className="text-xs font-black text-indigo-600 bg-indigo-50 px-2 py-1 rounded-xl">
                          {s.staffCount} Kru On-Duty
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab('hr')}
                  className="w-full mt-3 py-2 bg-slate-50 hover:bg-slate-100 text-indigo-600 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border border-slate-100 cursor-pointer"
                >
                  <span>Lihat Presensi & Foto Selfie Lengkap</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Perbandingan Antar Cabang & Komposisi Bayar */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Store className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-xs font-black uppercase text-slate-800">Perbandingan Kinerja Outlet</h3>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">BTP vs Perintis</span>
                </div>

                {outletComparison.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Belum ada transaksi pada periode ini.</p>
                ) : (
                  <div className="space-y-3">
                    {outletComparison.map((out) => (
                      <div key={out.name} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="font-extrabold text-sm text-slate-900">{out.name}</span>
                          <span className="font-black text-sm text-[#ff6f3c]">Rp {out.omset.toLocaleString('id-ID')}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-[11px] pt-1 border-t border-slate-200/60">
                          <div>
                            <span className="text-slate-400 block">Struk:</span>
                            <span className="font-bold text-slate-700">{out.bills} Bill</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Keluar Laci:</span>
                            <span className="font-bold text-rose-600">Rp {out.cashExpense.toLocaleString('id-ID')}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Beban Non-Kasir:</span>
                            <span className="font-bold text-indigo-700">Rp {out.nonCashExpense.toLocaleString('id-ID')}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Selisih Kas:</span>
                            <span className={`font-bold ${out.cashDiff < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                              {out.cashDiff === 0 ? 'Pas' : `Rp ${out.cashDiff.toLocaleString('id-ID')}`}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-black uppercase text-slate-800">Komposisi Pembayaran</h3>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">Tunai vs Non-Tunai</span>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <Banknote className="w-4 h-4 text-emerald-600" />
                      <span className="font-bold text-slate-700">Tunai / Uang Fisik</span>
                    </div>
                    <span className="font-black text-slate-900">Rp {paymentBreakdown.cash.toLocaleString('id-ID')}</span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-indigo-600" />
                      <span className="font-bold text-slate-700">QRIS / Transfer Bank</span>
                    </div>
                    <span className="font-black text-indigo-700">Rp {paymentBreakdown.qris.toLocaleString('id-ID')}</span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-emerald-700" />
                      <span className="font-bold text-emerald-700">GrabFood</span>
                    </div>
                    <span className="font-black text-slate-900">Rp {paymentBreakdown.grab.toLocaleString('id-ID')}</span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-red-600" />
                      <span className="font-bold text-red-600">GoFood</span>
                    </div>
                    <span className="font-black text-slate-900">Rp {paymentBreakdown.gofood.toLocaleString('id-ID')}</span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-[#ff6f3c]" />
                      <span className="font-bold text-[#ff6f3c]">ShopeeFood</span>
                    </div>
                    <span className="font-black text-slate-900">Rp {paymentBreakdown.shopee.toLocaleString('id-ID')}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Riwayat Beban Kas Laci & Non-Kasir */}
            {expenseLogs.length > 0 && (
              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-rose-600" />
                    <h3 className="text-xs font-black uppercase text-slate-800">
                      Rincian Pengeluaran Kasir / Kas Laci ({expenseLogs.length} Transaksi)
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">
                    Memotong Kas Fisik
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                        <th className="py-2.5 px-3">Tanggal & Cabang</th>
                        <th className="py-2.5 px-3">Shift & Kasir</th>
                        <th className="py-2.5 px-3 text-right">Nominal</th>
                        <th className="py-2.5 px-3">Keperluan / Catatan Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {expenseLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-800">{log.outlet}</div>
                            <div className="text-[10px] text-slate-400">{log.date}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-700">{log.shift}</span>
                            <div className="text-[10px] text-slate-400">{log.cashier}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-rose-600">
                            -Rp {log.nominal.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <span className="bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100 text-[11px] block sm:inline-block">
                              "{log.notes}"
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {nonCashExpenseLogs.length > 0 && (
              <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-xs font-black uppercase text-slate-800">
                      Rincian Beban Non-Kasir: Rumah Produksi & Vendor ({nonCashExpenseLogs.length} Beban)
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                    TIDAK Memotong Kasir
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                        <th className="py-2.5 px-3">Tanggal & Cabang</th>
                        <th className="py-2.5 px-3">Kategori Beban</th>
                        <th className="py-2.5 px-3">Shift & Pelapor</th>
                        <th className="py-2.5 px-3 text-right">Nominal Tagihan</th>
                        <th className="py-2.5 px-3">Keterangan / Rincian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {nonCashExpenseLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-800">{log.outlet}</div>
                            <div className="text-[10px] text-slate-400">{log.date}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-800 rounded-md text-[10px] font-black uppercase">
                              {log.category}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-700">{log.shift}</span>
                            <div className="text-[10px] text-slate-400">{log.cashier}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-indigo-700">
                            Rp {log.nominal.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <span className="bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100 text-[11px] block sm:inline-block">
                              "{log.notes}"
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        )}
      </main>
    </div>
  );
}