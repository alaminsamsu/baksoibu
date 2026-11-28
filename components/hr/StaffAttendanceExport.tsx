'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { 
  FileSpreadsheet, 
  Download, 
  Calendar, 
  MapPin, 
  RefreshCw, 
  Users, 
  CheckCircle2, 
  Clock, 
  ChevronLeft,
  ChevronRight,
  AlertTriangle
} from 'lucide-react';

interface Props {
  user?: any;
}

interface StaffSummaryRow {
  staffKey: string;
  staffName: string;
  role: string;
  outlets: string[];
  totalWorkingDays: number;
  totalSessions: number;
  shift1Count: number;
  shift2Count: number;
  onTimeCount: number;
  lateCount: number;
  totalLateMinutes: number;
  forgotCheckoutCount: number;
  totalWorkMinutes: number;
  approvedOvertimeHours: number;
  dailyLogs: any[];
}

export default function StaffAttendanceExport({ user }: Props) {
  const getDefaultPayrollMonth = () => {
    const now = new Date();
    const witaDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(now);
    const [y, m, d] = witaDateStr.split('-').map(Number);
    if (d > 28) {
      const next = new Date(y, m, 1);
      return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    }
    return `${y}-${String(m).padStart(2, '0')}`;
  };

  const [selectedMonth, setSelectedMonth] = useState<string>(getDefaultPayrollMonth());
  const [selectedLoc, setSelectedLoc] = useState<string>('all');
  const [activeViewTab, setActiveViewTab] = useState<'SUMMARY' | 'PER_STAFF_DETAIL'>('SUMMARY');
  const [locations, setLocations] = useState<any[]>([]);
  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [overtimeData, setOvertimeData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Rentang Cut-Off: Tanggal 28 bulan lalu s/d Tanggal 28 bulan dipilih
  const cutOffRange = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const prevMonthDate = new Date(year, month - 2, 1);
    const startYear = prevMonthDate.getFullYear();
    const startMonth = String(prevMonthDate.getMonth() + 1).padStart(2, '0');
    const startDate = `${startYear}-${startMonth}-28`;
    const endDate = `${year}-${String(month).padStart(2, '0')}-28`;

    const fmt = (dateStr: string) =>
      new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }).format(new Date(`${dateStr}T00:00:00`));

    return {
      startDate,
      endDate,
      label: `${fmt(startDate)} – ${fmt(endDate)}`
    };
  }, [selectedMonth]);

  const shiftMonth = (delta: number) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const d = new Date(year, month - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  useEffect(() => {
    async function fetchLocations() {
      const { data } = await supabase.from('locations').select('id, name').order('name');
      if (data) setLocations(data);
    }
    fetchLocations();
  }, []);

  const fetchMonthlyAttendance = async () => {
    setLoading(true);
    try {
      const { startDate, endDate } = cutOffRange;

      const { data, error } = await supabase
        .from('staff_attendances')
        .select(`
          id,
          staff_name,
          role,
          shift,
          attendance_date,
          clock_in,
          clock_out,
          location_id,
          locations(name)
        `)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)
        .order('attendance_date', { ascending: true })
        .order('clock_in', { ascending: true });

      if (error) throw error;
      setAttendanceData(data || []);

      const { data: otData } = await supabase
        .from('overtime_requests')
        .select('id, staff_name, location_id, request_date, estimated_hours, status')
        .eq('status', 'APPROVED')
        .gte('request_date', startDate)
        .lte('request_date', endDate);

      setOvertimeData(otData || []);
    } catch (err: any) {
      console.error('Gagal mengambil histori presensi:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMonthlyAttendance();
  }, [cutOffRange]);

  const getWitaHourMinute = (isoString?: string): { hour: number; minute: number; totalMinutes: number } | null => {
    if (!isoString) return null;
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Makassar',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(new Date(isoString));

      const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
      const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
      return { hour, minute, totalMinutes: hour * 60 + minute };
    } catch {
      return null;
    }
  };

  // Shift 2 otomatis jika clock-in >= 13:00 WITA; masuk baku 16:00 + toleransi 15 mnt (16:15)
  const evaluateAttendanceRecord = (row: any) => {
    const timeInfo = getWitaHourMinute(row.clock_in);
    let effectiveShift: 'SHIFT_1' | 'SHIFT_2' | 'FULL_DAY' =
      row.shift === 'SHIFT_2' ? 'SHIFT_2' : row.shift === 'FULL_DAY' ? 'FULL_DAY' : 'SHIFT_1';

    if (timeInfo && timeInfo.hour >= 13 && effectiveShift === 'SHIFT_1') {
      effectiveShift = 'SHIFT_2';
    }

    if (!timeInfo) {
      return {
        effectiveShift,
        isLate: false,
        lateMinutes: 0,
        statusLabel: 'TANPA JAM MASUK'
      };
    }

    const scheduledStart = effectiveShift === 'SHIFT_2' ? 16 * 60 : 9 * 60;
    const toleranceLimit = scheduledStart + 15;

    if (timeInfo.totalMinutes > toleranceLimit) {
      const lateMins = timeInfo.totalMinutes - scheduledStart;
      return {
        effectiveShift,
        isLate: true,
        lateMinutes: lateMins,
        statusLabel: `TERLAMBAT (${lateMins} mnt)`
      };
    }

    return {
      effectiveShift,
      isLate: false,
      lateMinutes: 0,
      statusLabel: 'TEPAT WAKTU'
    };
  };

  const getWorkMinutes = (inTimeStr?: string, outTimeStr?: string) => {
    if (!inTimeStr || !outTimeStr) return 0;
    const diffMs = new Date(outTimeStr).getTime() - new Date(inTimeStr).getTime();
    return diffMs > 0 ? Math.floor(diffMs / (1000 * 60)) : 0;
  };

  const formatDurationText = (totalMins: number) => {
    if (totalMins <= 0) return '-';
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return `${h}j ${m}m`;
  };

  const formatTimeWita = (isoString?: string) => {
    if (!isoString) return '-';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date(isoString));
    } catch {
      return '-';
    }
  };

  const formatDateIndo = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(new Date(`${dateStr}T00:00:00`));
    } catch {
      return dateStr;
    }
  };

  const buildSummaryByLocation = (targetLocId: string) => {
    const filteredAtt =
      targetLocId === 'all'
        ? attendanceData
        : attendanceData.filter((a) => String(a.location_id) === String(targetLocId));

    const filteredOt =
      targetLocId === 'all'
        ? overtimeData
        : overtimeData.filter((o) => String(o.location_id) === String(targetLocId));

    const staffMap: Record<
      string,
      StaffSummaryRow & { uniqueDates: Set<string>; outletSet: Set<string> }
    > = {};

    filteredAtt.forEach((row) => {
      const rawName = (row.staff_name || 'Tanpa Nama').trim();
      const key = rawName.toLowerCase();
      const evalRes = evaluateAttendanceRecord(row);
      const workMins = getWorkMinutes(row.clock_in, row.clock_out);
      const outletName = row.locations?.name ? `Outlet ${row.locations.name}` : '-';

      if (!staffMap[key]) {
        staffMap[key] = {
          staffKey: key,
          staffName: rawName,
          role: row.role || 'Kru',
          outlets: [],
          totalWorkingDays: 0,
          totalSessions: 0,
          shift1Count: 0,
          shift2Count: 0,
          onTimeCount: 0,
          lateCount: 0,
          totalLateMinutes: 0,
          forgotCheckoutCount: 0,
          totalWorkMinutes: 0,
          approvedOvertimeHours: 0,
          dailyLogs: [],
          uniqueDates: new Set<string>(),
          outletSet: new Set<string>()
        };
      }

      const entry = staffMap[key];
      if (row.attendance_date) entry.uniqueDates.add(row.attendance_date);
      if (outletName !== '-') entry.outletSet.add(outletName);
      entry.totalSessions += 1;
      entry.dailyLogs.push(row);

      if (evalRes.effectiveShift === 'SHIFT_2') entry.shift2Count += 1;
      else entry.shift1Count += 1;

      if (evalRes.isLate) {
        entry.lateCount += 1;
        entry.totalLateMinutes += evalRes.lateMinutes;
      } else {
        entry.onTimeCount += 1;
      }

      if (!row.clock_out) entry.forgotCheckoutCount += 1;
      entry.totalWorkMinutes += workMins;
    });

    filteredOt.forEach((ot) => {
      const key = (ot.staff_name || '').trim().toLowerCase();
      if (staffMap[key]) {
        staffMap[key].approvedOvertimeHours += Number(ot.estimated_hours || 0);
      }
    });

    const summaryRows: StaffSummaryRow[] = Object.values(staffMap)
      .map((item) => {
        const sortedDaily = [...item.dailyLogs].sort((a, b) => {
          const dCmp = (a.attendance_date || '').localeCompare(b.attendance_date || '');
          if (dCmp !== 0) return dCmp;
          return (a.clock_in || '').localeCompare(b.clock_in || '');
        });

        return {
          staffKey: item.staffKey,
          staffName: item.staffName,
          role: item.role,
          outlets: Array.from(item.outletSet),
          totalWorkingDays: item.uniqueDates.size,
          totalSessions: item.totalSessions,
          shift1Count: item.shift1Count,
          shift2Count: item.shift2Count,
          onTimeCount: item.onTimeCount,
          lateCount: item.lateCount,
          totalLateMinutes: item.totalLateMinutes,
          forgotCheckoutCount: item.forgotCheckoutCount,
          totalWorkMinutes: item.totalWorkMinutes,
          approvedOvertimeHours: Math.round(item.approvedOvertimeHours * 10) / 10,
          dailyLogs: sortedDaily
        };
      })
      .sort((a, b) => a.staffName.localeCompare(b.staffName));

    return { filteredAtt, summaryRows };
  };

  const { filteredAtt: displayedAttendance, summaryRows: displayedSummary } = useMemo(
    () => buildSummaryByLocation(selectedLoc),
    [attendanceData, overtimeData, selectedLoc]
  );

  const perintisLoc = useMemo(
    () => locations.find((l) => (l.name || '').toLowerCase().includes('perintis')),
    [locations]
  );
  const btpLoc = useMemo(
    () => locations.find((l) => (l.name || '').toLowerCase().includes('btp')),
    [locations]
  );

  const exportCsvForTarget = (targetLocId: string, customLabel?: string) => {
    const { filteredAtt, summaryRows } = buildSummaryByLocation(targetLocId);

    if (filteredAtt.length === 0) {
      alert(`Tidak ada data presensi untuk ${customLabel || 'cabang ini'} pada periode ${cutOffRange.label}.`);
      return;
    }

    const locLabel =
      customLabel ||
      (targetLocId === 'all'
        ? 'Semua_Cabang'
        : `Outlet_${(locations.find((l) => String(l.id) === String(targetLocId))?.name || 'Cabang').replace(/\s+/g, '_')}`);

    const lines: string[] = [];

    lines.push(`"LAPORAN ABSENSI & REKAP PENGGAJIAN SDM BAKSO IBU"`);
    lines.push(`"Cabang";"${locLabel.replace(/_/g, ' ')}"`);
    lines.push(`"Periode Cut-Off";"${cutOffRange.label} (${cutOffRange.startDate} s/d ${cutOffRange.endDate})"`);
    lines.push(`"Aturan Jam Masuk";"Shift 1 (< 13:00): Masuk 09:00 (Tol 15m) | Shift 2 (>= 13:00): Masuk 16:00 (Tol 15m)"`);
    lines.push('');

    // BAGIAN 1: REKAP RINGKASAN PER KARYAWAN
    lines.push(`"=== BAGIAN 1: RINGKASAN TOTAL HARI KERJA PER KARYAWAN (SIAP PAYROLL) ==="`);
    const summaryHeaders = [
      'No',
      'Nama Karyawan',
      'Jabatan',
      'Outlet Tugas',
      'Total Hari Kerja (Hadir)',
      'Total Shift Dijalani',
      'Total Shift 1',
      'Total Shift 2',
      'Tepat Waktu',
      'Terlambat (Kali)',
      'Total Menit Terlambat',
      'Lupa Check-Out',
      'Total Jam Kerja',
      'Lembur ACC (Jam)',
      'Gaji Pokok (Rp)',
      'Uang Makan / Transport (Rp)',
      'Upah Lembur (Rp)',
      'Potongan Terlambat (Rp)',
      'Total Gaji Diterima (Rp)'
    ];
    lines.push(summaryHeaders.join(';'));

    summaryRows.forEach((s, idx) => {
      lines.push(
        [
          `"${idx + 1}"`,
          `"${s.staffName}"`,
          `"${s.role}"`,
          `"${s.outlets.join(', ') || '-'}"`,
          `"${s.totalWorkingDays}"`,
          `"${s.totalSessions}"`,
          `"${s.shift1Count}"`,
          `"${s.shift2Count}"`,
          `"${s.onTimeCount}"`,
          `"${s.lateCount}"`,
          `"${s.totalLateMinutes}"`,
          `"${s.forgotCheckoutCount}"`,
          `"${formatDurationText(s.totalWorkMinutes)}"`,
          `"${s.approvedOvertimeHours}"`,
          `""`,
          `""`,
          `""`,
          `""`,
          `""`
        ].join(';')
      );
    });

    lines.push('');
    lines.push('');

    // BAGIAN 2: DETAIL HARIAN DIKELOMPOKKAN PER KARYAWAN
    lines.push(`"=== BAGIAN 2: DETAIL KEHADIRAN HARIAN PER KARYAWAN ==="`);

    summaryRows.forEach((staff, sIdx) => {
      lines.push('');
      lines.push(
        `"${sIdx + 1}. ${staff.staffName.toUpperCase()} (${staff.role}) - Total Hadir: ${staff.totalWorkingDays} Hari (${staff.shift1Count} Shift 1, ${staff.shift2Count} Shift 2, ${staff.lateCount}x Telat)"`
      );
      lines.push(
        [
          'Hari ke-',
          'Tanggal',
          'Hari',
          'Outlet',
          'Shift',
          'Jam Masuk (WITA)',
          'Jam Pulang (WITA)',
          'Durasi Kerja',
          'Status Kedisiplinan',
          'Menit Terlambat',
          'Status Check-Out'
        ].join(';')
      );

      staff.dailyLogs.forEach((row, dIdx) => {
        const outletName = row.locations?.name ? `Outlet ${row.locations.name}` : '-';
        const inWita = formatTimeWita(row.clock_in);
        const outWita = formatTimeWita(row.clock_out);
        const duration = formatDurationText(getWorkMinutes(row.clock_in, row.clock_out));
        const evalRes = evaluateAttendanceRecord(row);
        const shiftLabel =
          evalRes.effectiveShift === 'SHIFT_2'
            ? 'Shift 2'
            : evalRes.effectiveShift === 'FULL_DAY'
            ? 'Full Day'
            : 'Shift 1';
        const statusCheckout = row.clock_out ? 'SELESAI' : 'LUPA CHECK-OUT';
        const dayName = new Intl.DateTimeFormat('id-ID', { weekday: 'long' }).format(
          new Date(`${row.attendance_date}T00:00:00`)
        );

        lines.push(
          [
            `"${dIdx + 1}"`,
            `"${row.attendance_date}"`,
            `"${dayName}"`,
            `"${outletName}"`,
            `"${shiftLabel}"`,
            `"${inWita}"`,
            `"${outWita}"`,
            `"${duration}"`,
            `"${evalRes.statusLabel}"`,
            `"${evalRes.lateMinutes}"`,
            `"${statusCheckout}"`
          ].join(';')
        );
      });
    });

    const csvContent = lines.join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Absensi_${locLabel}_${cutOffRange.startDate}_sd_${cutOffRange.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const totalSessions = displayedAttendance.length;
  const totalUniqueStaff = displayedSummary.length;
  const totalLateSessions = displayedAttendance.filter((a) => evaluateAttendanceRecord(a).isLate).length;
  const forgotCheckoutSessions = displayedAttendance.filter((a) => !a.clock_out).length;

  return (
    <div className="bg-white rounded-3xl border border-slate-100 p-6 sm:p-8 shadow-xs space-y-6 font-sans">
      {/* Header Widget */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-5 border-b border-slate-100 gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 shadow-xs">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              Rekap Absensi & Penggajian SDM (Cut-Off 28 – 28)
            </h2>
            <p className="text-xs font-medium text-slate-500">
              Periode Aktif: <b className="text-indigo-700">{cutOffRange.label}</b> • Absen ≥ 13:00 = Shift 2 (Masuk 16:00, Tol. 15m)
            </p>
          </div>
        </div>

        {/* Tombol Ekspor CSV Terpisah Per Cabang */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchMonthlyAttendance}
            className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-2xl border border-slate-200 transition-all cursor-pointer"
            title="Segarkan Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {perintisLoc && (
            <button
              type="button"
              onClick={() => exportCsvForTarget(String(perintisLoc.id), 'Outlet_Perintis')}
              disabled={loading}
              className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Perintis</span>
            </button>
          )}

          {btpLoc && (
            <button
              type="button"
              onClick={() => exportCsvForTarget(String(btpLoc.id), 'Outlet_BTP')}
              disabled={loading}
              className="px-3.5 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV BTP</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => exportCsvForTarget(selectedLoc)}
            disabled={loading || displayedAttendance.length === 0}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-xs font-black flex items-center gap-2 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{selectedLoc === 'all' ? 'CSV Semua Cabang' : 'Unduh CSV Terpilih'}</span>
          </button>
        </div>
      </div>

      {/* Filter: Periode Cut-Off Bulan & Cabang */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
        <div>
          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" /> Pilih Bulan Penggajian (Tgl 28 Bulan Lalu – 28 Bulan Ini)
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl text-slate-700 cursor-pointer"
              title="Bulan Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-black text-slate-800 focus:outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl text-slate-700 cursor-pointer"
              title="Bulan Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400" /> Filter Tampilan Cabang Outlet
          </label>
          <select
            value={selectedLoc}
            onChange={(e) => setSelectedLoc(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
          >
            <option value="all">Semua Cabang Outlet</option>
            {locations.map((loc) => (
              <option key={loc.id} value={String(loc.id)}>
                Outlet {loc.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Kartu Ringkasan Statistik */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
          <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Jumlah Kru Aktif
          </span>
          <span className="text-xl font-black text-slate-900 mt-1 block">
            {totalUniqueStaff} <span className="text-xs font-normal text-slate-400">orang</span>
          </span>
          <span className="text-[10px] text-slate-500">{totalSessions} total shift masuk</span>
        </div>

        <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl">
          <span className="text-[10px] font-black uppercase text-emerald-700 block tracking-wider flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Tepat Waktu
          </span>
          <span className="text-xl font-black text-emerald-700 mt-1 block">
            {totalSessions - totalLateSessions} <span className="text-xs font-normal text-emerald-600">sesi</span>
          </span>
          <span className="text-[10px] text-emerald-600">S1 ≤ 09:15 • S2 ≤ 16:15</span>
        </div>

        <div className="p-4 bg-rose-50/50 border border-rose-100 rounded-2xl">
          <span className="text-[10px] font-black uppercase text-rose-700 block tracking-wider flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Terlambat
          </span>
          <span className="text-xl font-black text-rose-700 mt-1 block">
            {totalLateSessions} <span className="text-xs font-normal text-rose-600">sesi</span>
          </span>
          <span className="text-[10px] text-rose-600">Melewati toleransi 15 mnt</span>
        </div>

        <div className="p-4 bg-amber-50/50 border border-amber-100 rounded-2xl">
          <span className="text-[10px] font-black uppercase text-amber-700 block tracking-wider flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Belum / Lupa Out
          </span>
          <span className="text-xl font-black text-amber-700 mt-1 block">
            {forgotCheckoutSessions} <span className="text-xs font-normal text-amber-600">sesi</span>
          </span>
          <span className="text-[10px] text-amber-600">Perlu cek jam pulang</span>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-1.5 rounded-2xl border border-slate-100 w-fit">
        <button
          type="button"
          onClick={() => setActiveViewTab('SUMMARY')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeViewTab === 'SUMMARY'
              ? 'bg-white text-indigo-900 shadow-xs'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          1. Ringkasan Total Hari Kerja ({displayedSummary.length} Orang)
        </button>
        <button
          type="button"
          onClick={() => setActiveViewTab('PER_STAFF_DETAIL')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeViewTab === 'PER_STAFF_DETAIL'
              ? 'bg-white text-indigo-900 shadow-xs'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          2. Detail Harian per Karyawan ({displayedAttendance.length} Catatan)
        </button>
      </div>

      {/* TAB 1: RINGKASAN PER KARYAWAN */}
      {activeViewTab === 'SUMMARY' ? (
        <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto max-h-[32rem] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50/95 border-b border-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider backdrop-blur-xs">
                <tr>
                  <th className="py-3 px-4">Nama Karyawan</th>
                  <th className="py-3 px-3">Outlet Tugas</th>
                  <th className="py-3 px-3 text-center bg-indigo-50/60 text-indigo-900">Total Hari Kerja</th>
                  <th className="py-3 px-3 text-center">Shift 1 / Shift 2</th>
                  <th className="py-3 px-3 text-center">Tepat / Telat</th>
                  <th className="py-3 px-3 text-center">Total Telat</th>
                  <th className="py-3 px-3 text-center">Lembur ACC</th>
                  <th className="py-3 px-4 text-center">Total Jam Kerja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-semibold">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      Menghitung rekap hari kerja periode {cutOffRange.label}...
                    </td>
                  </tr>
                ) : displayedSummary.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      Belum ada data presensi pada periode {cutOffRange.label}.
                    </td>
                  </tr>
                ) : (
                  displayedSummary.map((row) => (
                    <tr key={row.staffKey} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900">{row.staffName}</div>
                        <div className="text-[10px] text-slate-400 uppercase">{row.role}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 text-[11px]">
                        {row.outlets.join(', ') || '-'}
                      </td>
                      <td className="py-3 px-3 text-center bg-indigo-50/30">
                        <span className="text-sm font-black text-indigo-900">
                          {row.totalWorkingDays} Hari
                        </span>
                        <span className="block text-[10px] text-indigo-500">
                          ({row.totalSessions} shift)
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center text-slate-700">
                        <span className="font-bold">{row.shift1Count} S1</span> •{' '}
                        <span className="font-bold text-indigo-700">{row.shift2Count} S2</span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="text-emerald-700 font-bold">{row.onTimeCount} Pas</span> •{' '}
                        <span className={row.lateCount > 0 ? 'text-rose-600 font-black' : 'text-slate-400'}>
                          {row.lateCount} Telat
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {row.totalLateMinutes > 0 ? (
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-black text-[11px]">
                            {row.totalLateMinutes} mnt
                          </span>
                        ) : (
                          <span className="text-slate-400">0 mnt</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {row.approvedOvertimeHours > 0 ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-black text-[11px]">
                            +{row.approvedOvertimeHours} Jam
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-700">
                        {formatDurationText(row.totalWorkMinutes)}
                        {row.forgotCheckoutCount > 0 && (
                          <span className="block text-[9px] text-amber-600 font-bold">
                            ({row.forgotCheckoutCount}x lupa out)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* TAB 2: DETAIL HARIAN DIKELOMPOKKAN PER KARYAWAN */
        <div className="space-y-4 max-h-[38rem] overflow-y-auto pr-1">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400 font-bold">
              Memuat detail harian per karyawan...
            </div>
          ) : displayedSummary.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 font-bold">
              Belum ada data presensi pada periode {cutOffRange.label}.
            </div>
          ) : (
            displayedSummary.map((staff) => (
              <div
                key={staff.staffKey}
                className="border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs"
              >
                <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-black text-xs uppercase tracking-wide">
                      {staff.staffName}
                    </span>
                    <span className="ml-2 text-[10px] font-bold text-slate-300 uppercase">
                      ({staff.role} • {staff.outlets.join(', ')})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-black">
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white">
                      Hadir: {staff.totalWorkingDays} Hari
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-200">
                      {staff.shift1Count} S1 • {staff.shift2Count} S2
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md ${
                        staff.lateCount > 0
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {staff.lateCount > 0 ? `Telat ${staff.lateCount}x (${staff.totalLateMinutes} mnt)` : 'Selalu Tepat Waktu'}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase text-slate-400">
                      <tr>
                        <th className="py-2 px-4 w-12">No</th>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Outlet</th>
                        <th className="py-2 px-3">Shift</th>
                        <th className="py-2 px-3 text-center">Jam Masuk</th>
                        <th className="py-2 px-3 text-center">Jam Pulang</th>
                        <th className="py-2 px-3 text-center">Durasi</th>
                        <th className="py-2 px-4 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold">
                      {staff.dailyLogs.map((log, dIdx) => {
                        const evalRes = evaluateAttendanceRecord(log);
                        return (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td className="py-2 px-4 text-slate-400 font-bold">{dIdx + 1}</td>
                            <td className="py-2 px-3 font-bold text-slate-800">
                              {formatDateIndo(log.attendance_date)}
                            </td>
                            <td className="py-2 px-3 text-slate-600 text-[11px]">
                              {log.locations?.name ? `Outlet ${log.locations.name}` : '-'}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  evalRes.effectiveShift === 'SHIFT_2'
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {evalRes.effectiveShift === 'SHIFT_2' ? 'Shift 2' : 'Shift 1'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-center font-black text-indigo-700">
                              {formatTimeWita(log.clock_in)}
                            </td>
                            <td className="py-2 px-3 text-center font-black text-slate-700">
                              {formatTimeWita(log.clock_out)}
                            </td>
                            <td className="py-2 px-3 text-center text-slate-500">
                              {formatDurationText(getWorkMinutes(log.clock_in, log.clock_out))}
                            </td>
                            <td className="py-2 px-4 text-center">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  evalRes.isLate
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {evalRes.statusLabel}
                              </span>
                              {!log.clock_out && (
                                <span className="block text-[9px] text-amber-600 font-bold">
                                  Lupa Check-Out
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}