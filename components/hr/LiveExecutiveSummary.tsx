'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { 
  Users, 
  Calendar, 
  MapPin, 
  RefreshCw, 
  ExternalLink,
  Download,
  Building2,
  ShieldCheck,
  AlertCircle,
  FileSpreadsheet,
  Camera,
  X,
  UserPlus,
  Edit3,
  UserCheck,
  UserX,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Copy
} from 'lucide-react';

interface LoginAccount {
  id: string;
  username: string;
  is_active: boolean;
  must_change_pin: boolean;
  staff_profile_id?: string | null;
}

// Panggil API server dengan sesi login (Fase 0B)
async function authedFetch(input: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sesi berakhir. Silakan login ulang.');
  const res = await fetch(input, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Permintaan gagal.');
  return json;
}

const JABATAN_OPTIONS = ['KASIR', 'KITCHEN', 'RUNNER', 'LEADER', 'HR', 'ADMIN'];

interface StaffProfile {
  id: string;
  full_name: string;
  nickname: string;
  role: string;
  primary_location_id?: string;
  is_active?: boolean;
  pin?: string;
  phone_number?: string;
}

export default function LiveExecutiveSummary() {
  const todayWita = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());

  // Default periode payroll: jika tanggal >= 26, otomatis masuk ke periode bulan berikutnya
  const getDefaultPayrollMonth = () => {
    const [y, m, d] = todayWita.split('-').map(Number);
    if (d >= 26) {
      const next = new Date(y, m, 1);
      return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    }
    return `${y}-${String(m).padStart(2, '0')}`;
  };

  const [selectedDate, setSelectedDate] = useState<string>(todayWita);
  const [selectedMonth, setSelectedMonth] = useState<string>(getDefaultPayrollMonth());
  const [selectedLoc, setSelectedLoc] = useState<string>('all');
  const [activeSubTab, setActiveSubTab] = useState<'log' | 'database'>('database');

  const [locations, setLocations] = useState<any[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingDaily, setDownloadingDaily] = useState(false);
  const [downloadingMonthly, setDownloadingMonthly] = useState(false);

  // Modal Preview Foto Selfie
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; name: string } | null>(null);

  // Modal Tambah / Edit Pegawai
  const [showStaffModal, setShowStaffModal] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [formFullName, setFormFullName] = useState<string>('');
  const [formNickname, setFormNickname] = useState<string>('');
  const [formRole, setFormRole] = useState<string>('CREW');
  const [formLocationId, setFormLocationId] = useState<string>('');
  const [formIsActive, setFormIsActive] = useState<boolean>(true);
  const [savingStaff, setSavingStaff] = useState<boolean>(false);
  const [staffMessage, setStaffMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Akun login per pegawai (Fase 0B)
  const [accountsByStaff, setAccountsByStaff] = useState<Record<string, LoginAccount>>({});
  const [canManageAccounts, setCanManageAccounts] = useState<boolean>(false);
  const [formCreateAccount, setFormCreateAccount] = useState<boolean>(true);
  const [accountBusyId, setAccountBusyId] = useState<string | null>(null);
  const [pinResult, setPinResult] = useState<{ name: string; username: string; pin: string } | null>(null);
  const [pinCopied, setPinCopied] = useState<boolean>(false);

  // Periode Cut-Off: Tanggal 26 bulan lalu s/d Tanggal 25 bulan dipilih
  const cutOffRange = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const prevMonthDate = new Date(year, month - 2, 1);
    const startYear = prevMonthDate.getFullYear();
    const startMonth = String(prevMonthDate.getMonth() + 1).padStart(2, '0');
    const startDate = `${startYear}-${startMonth}-26`;
    const endDate = `${year}-${String(month).padStart(2, '0')}-25`;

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

  const cleanLocationName = (name?: string) => {
    if (!name) return 'Semua Cabang / Pusat';
    return `Outlet ${name.replace(/^outlet\s+/i, '').trim()}`;
  };

  const fetchMasterData = async () => {
    try {
      const { data: locs } = await supabase.from('locations').select('*').order('name');
      if (locs) {
        setLocations(locs);
        if (!formLocationId && locs.length > 0) {
          setFormLocationId(String(locs[0].id));
        }
      }

      const { data: profiles, error: pError } = await supabase
        .from('staff_profiles')
        .select('*')
        .order('nickname', { ascending: true });

      if (pError) throw pError;
      setStaffProfiles(profiles || []);
      await fetchAccounts();
    } catch (err: any) {
      console.error('Gagal mengambil master data pegawai:', err.message);
    }
  };

  // Daftar akun login (hanya Owner & HR yang mendapat data; peran lain kolom akun disembunyikan)
  const fetchAccounts = async () => {
    try {
      const json = await authedFetch('/api/accounts');
      const map: Record<string, LoginAccount> = {};
      (json.users || []).forEach((u: LoginAccount) => {
        if (u.staff_profile_id) map[u.staff_profile_id] = u;
      });
      setAccountsByStaff(map);
      setCanManageAccounts(true);
    } catch {
      setCanManageAccounts(false);
    }
  };

  const showPin = (name: string, username: string, pin: string) => {
    setPinCopied(false);
    setPinResult({ name, username, pin });
  };

  const handleCreateAccount = async (p: StaffProfile) => {
    if (!confirm(`Buat akun login untuk ${p.full_name}?`)) return;
    setAccountBusyId(p.id);
    try {
      const json = await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'create_for_staff', staff_profile_id: p.id }),
      });
      showPin(p.full_name, json.username, json.pin);
      await fetchAccounts();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setAccountBusyId(null);
    }
  };

  const handleResetPin = async (p: StaffProfile, acc: LoginAccount) => {
    if (!confirm(`Reset PIN ${p.full_name}? PIN lama langsung tidak berlaku.`)) return;
    setAccountBusyId(p.id);
    try {
      const json = await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'reset', user_id: acc.id }),
      });
      showPin(p.full_name, json.username, json.pin);
      await fetchAccounts();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setAccountBusyId(null);
    }
  };

  const syncAccount = async (staffId: string) => {
    if (!canManageAccounts) return;
    try {
      await authedFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'sync_staff', staff_profile_id: staffId }),
      });
    } catch (err: any) {
      alert('Data pegawai tersimpan, tetapi akun login belum ikut diperbarui: ' + err.message);
    }
  };

  useEffect(() => {
    fetchMasterData();
  }, []);

  const fetchAttendanceData = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('staff_attendances')
        .select(`
          id,
          staff_name,
          role,
          shift,
          attendance_date,
          clock_in,
          clock_out,
          clock_in_lat,
          clock_in_lng,
          photo_url,
          location_id,
          locations(name)
        `)
        .eq('attendance_date', selectedDate)
        .order('clock_in', { ascending: true });

      if (selectedLoc !== 'all') {
        query = query.eq('location_id', selectedLoc);
      }

      const { data, error } = await query;
      if (error) throw error;
      setAttendances(data || []);
    } catch (err: any) {
      console.error('Gagal mengambil presensi SDM:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendanceData();
  }, [selectedDate, selectedLoc]);

  const getLocationName = (item: any) => {
    if (!item?.locations) return '-';
    if (Array.isArray(item.locations)) {
      return item.locations[0]?.name || '-';
    }
    return (item.locations as any)?.name || '-';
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

  // Evaluasi jadwal & keterlambatan per peran:
  // - LEADER: masuk 12:00 – 20:00 (tol. 15 mnt -> 12:15)
  // - HR: masuk 09:00 – 17:00 (tol. 15 mnt -> 09:15)
  // - Kru lainnya: Shift 1 (< 13:00, masuk 08:00 +15m) | Shift 2 (>= 13:00, masuk 16:00 +15m)
  const evaluateAttendanceStatus = (item: any) => {
    const timeInfo = getWitaHourMinute(item.clock_in);
    const roleUpper = (item.role || '').toUpperCase();
    const isLeaderRole = roleUpper.includes('LEADER');
    const isHrRole = roleUpper === 'HR' || roleUpper.includes('HRD') || roleUpper.includes('HUMAN RESOURCE');

    let effectiveShift: 'SHIFT_1' | 'SHIFT_2' | 'FULL_DAY' | 'LEADER_SHIFT' | 'HR_SHIFT' =
      item.shift === 'SHIFT_2' ? 'SHIFT_2' : item.shift === 'FULL_DAY' ? 'FULL_DAY' : 'SHIFT_1';
    let scheduledStart = 8 * 60;
    let shiftLabel = 'Shift 1';

    if (isLeaderRole) {
      effectiveShift = 'LEADER_SHIFT';
      scheduledStart = 12 * 60;
      shiftLabel = 'Leader (12:00–20:00)';
    } else if (isHrRole) {
      effectiveShift = 'HR_SHIFT';
      scheduledStart = 9 * 60;
      shiftLabel = 'HR (09:00–17:00)';
    } else {
      if (timeInfo && timeInfo.hour >= 13 && effectiveShift === 'SHIFT_1') {
        effectiveShift = 'SHIFT_2';
      }
      if (effectiveShift === 'SHIFT_2') {
        scheduledStart = 16 * 60;
        shiftLabel = 'Shift 2';
      } else if (effectiveShift === 'FULL_DAY') {
        scheduledStart = 8 * 60;
        shiftLabel = 'Full Day';
      } else {
        scheduledStart = 8 * 60;
        shiftLabel = 'Shift 1';
      }
    }

    const toleranceLimit = scheduledStart + 15;
    let isLate = false;
    let lateMinutes = 0;

    if (timeInfo && timeInfo.totalMinutes > toleranceLimit) {
      isLate = true;
      lateMinutes = timeInfo.totalMinutes - scheduledStart;
    }

    const punctualityLabel = !timeInfo
      ? '-'
      : isLate
      ? `TERLAMBAT (${lateMinutes} mnt)`
      : 'TEPAT WAKTU';

    if (item.clock_out) {
      const start = new Date(item.clock_in).getTime();
      const end = new Date(item.clock_out).getTime();
      const diffMs = end - start;
      const diffMins = diffMs > 0 ? Math.floor(diffMs / (1000 * 60)) : 0;
      const hours = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      return {
        effectiveShift,
        shiftLabel,
        isLate,
        lateMinutes,
        punctualityLabel,
        workMinutes: diffMins,
        isForgotten: false,
        checkOutDisplay: formatTimeWita(item.clock_out),
        durationDisplay: diffMins > 0 ? `${hours} Jam ${mins} Menit` : '-',
        statusDisplay: 'SELESAI'
      };
    }

    const witaHour = parseInt(
      new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', hour: 'numeric', hour12: false }).format(new Date()),
      10
    );

    const isOldDate = item.attendance_date < todayWita;
    const isPast1AMDawn = item.attendance_date === todayWita && (witaHour >= 1 && witaHour < 6);
    const isForgotten = isOldDate || isPast1AMDawn;

    if (isForgotten) {
      const defaultDuration = effectiveShift === 'FULL_DAY' ? '12 Jam (Standar)' : '8 Jam (Standar)';
      return {
        effectiveShift,
        shiftLabel,
        isLate,
        lateMinutes,
        punctualityLabel,
        workMinutes: effectiveShift === 'FULL_DAY' ? 720 : 480,
        isForgotten: true,
        checkOutDisplay: 'Lupa Check-Out',
        durationDisplay: defaultDuration,
        statusDisplay: 'LUPA CHECK-OUT'
      };
    }

    return {
      effectiveShift,
      shiftLabel,
      isLate,
      lateMinutes,
      punctualityLabel,
      workMinutes: 0,
      isForgotten: false,
      checkOutDisplay: '-',
      durationDisplay: 'Sedang Bertugas',
      statusDisplay: 'SEDANG BERTUGAS'
    };
  };

  const formatDurationText = (totalMins: number) => {
    if (totalMins <= 0) return '-';
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return `${h} Jam ${m} Menit`;
  };

  const totalActiveStaff = staffProfiles.filter((s) => s.is_active !== false).length;
  const totalHadirHariIni = attendances.length;
  const totalOutletCount = locations.length;

  const outletAttendanceCards = useMemo(() => {
    return locations.map((loc) => {
      const locAttendances = attendances.filter((a) => a.location_id === loc.id);
      const leader = locAttendances.find(
        (a) => (a.role || '').toUpperCase().includes('LEADER') || (a.role || '').toUpperCase().includes('KEPALA')
      );
      return {
        id: loc.id,
        name: loc.name,
        leaderName: leader ? leader.staff_name : null,
        staffList: locAttendances.map((a) => a.staff_name),
      };
    });
  }, [locations, attendances]);

  const perintisLoc = useMemo(
    () => locations.find((l) => (l.name || '').toLowerCase().includes('perintis')),
    [locations]
  );
  const btpLoc = useMemo(
    () => locations.find((l) => (l.name || '').toLowerCase().includes('btp')),
    [locations]
  );

  // Modal Handler Tambah Karyawan
  const handleOpenCreateModal = () => {
    setModalMode('create');
    setEditingStaffId(null);
    setFormFullName('');
    setFormNickname('');
    setFormRole('KASIR');
    setFormIsActive(true);
    setFormCreateAccount(true);
    if (locations.length > 0) setFormLocationId(String(locations[0].id));
    setStaffMessage(null);
    setShowStaffModal(true);
  };

  // Modal Handler Edit Karyawan
  const handleOpenEditModal = (p: StaffProfile) => {
    setModalMode('edit');
    setEditingStaffId(p.id);
    setFormFullName(p.full_name || '');
    setFormNickname(p.nickname || '');
    setFormRole(p.role || 'CREW');
    setFormLocationId(p.primary_location_id ? String(p.primary_location_id) : (locations[0]?.id ? String(locations[0].id) : ''));
    setFormIsActive(p.is_active !== false);
    setStaffMessage(null);
    setShowStaffModal(true);
  };

  // Toggle Nonaktifkan / Aktifkan Pegawai
  const handleToggleStaffStatus = async (p: StaffProfile) => {
    const nextStatus = p.is_active === false ? true : false;
    const confirmText = nextStatus
      ? `Aktifkan kembali akun pegawai ${p.nickname}?`
      : `Nonaktifkan akun pegawai ${p.nickname}? Pegawai nonaktif tidak akan muncul saat check-in presensi.`;

    if (!confirm(confirmText)) return;

    try {
      const { error } = await supabase
        .from('staff_profiles')
        .update({ is_active: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', p.id);
      if (error) throw error;

      // Akun login ikut aktif / nonaktif
      await syncAccount(p.id);
      await fetchAccounts();

      setStaffProfiles((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, is_active: nextStatus } : item))
      );
    } catch (err: any) {
      alert('Gagal mengubah status: ' + err.message);
    }
  };

  // Simpan Tambah / Edit Karyawan
  const handleSaveStaffForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formFullName.trim() || !formNickname.trim()) {
      alert('Nama lengkap dan nama panggilan wajib diisi.');
      return;
    }

    setSavingStaff(true);
    setStaffMessage(null);

    try {
      const payload: any = {
        full_name: formFullName.trim(),
        nickname: formNickname.trim().toUpperCase(),
        role: formRole.toUpperCase(),
        primary_location_id: formLocationId || null,
        is_active: formIsActive,
        updated_at: new Date().toISOString()
      };

      if (modalMode === 'create') {
        const { data: created, error } = await supabase
          .from('staff_profiles')
          .insert([payload])
          .select('id')
          .single();
        if (error) throw error;

        if (formCreateAccount && formIsActive && created?.id) {
          try {
            const json = await authedFetch('/api/accounts', {
              method: 'POST',
              body: JSON.stringify({ action: 'create_for_staff', staff_profile_id: created.id }),
            });
            showPin(payload.full_name, json.username, json.pin);
          } catch (accErr: any) {
            alert('Pegawai tersimpan, tetapi akun login gagal dibuat: ' + accErr.message);
          }
        }
        setStaffMessage({ text: 'Karyawan baru berhasil ditambahkan!', type: 'success' });
      } else {
        const { error } = await supabase
          .from('staff_profiles')
          .update(payload)
          .eq('id', editingStaffId);
        if (error) throw error;

        // Nama, jabatan, outlet, dan status akun login ikut diperbarui
        if (editingStaffId) await syncAccount(editingStaffId);
        setStaffMessage({ text: 'Data karyawan berhasil diperbarui!', type: 'success' });
      }

      await fetchMasterData();
      setTimeout(() => {
        setShowStaffModal(false);
        setStaffMessage(null);
      }, 1000);
    } catch (err: any) {
      setStaffMessage({ text: err.message || 'Gagal menyimpan.', type: 'error' });
    } finally {
      setSavingStaff(false);
    }
  };

  // Ekspor CSV Harian
  const handleDownloadDailyCSV = () => {
    if (attendances.length === 0) {
      alert(`Tidak ada rekaman presensi pada tanggal ${selectedDate}.`);
      return;
    }

    setDownloadingDaily(true);
    try {
      const locLabel = selectedLoc === 'all' 
        ? 'Semua_Lokasi' 
        : (locations.find((l) => l.id === selectedLoc)?.name || 'Cabang').replace(/\s+/g, '_');

      const headers = [
        'Tanggal Presensi',
        'Nama Pegawai',
        'Peran / Jabatan',
        'Lokasi Outlet',
        'Shift / Jadwal',
        'Jam Masuk (Check-In)',
        'Jam Pulang (Check-Out)',
        'Durasi Kerja',
        'Kedisiplinan',
        'Status Presensi',
        'Titik GPS Terdeteksi',
        'Link Foto Selfie'
      ];

      const rows = attendances.map((item) => {
        const evaluated = evaluateAttendanceStatus(item);
        const checkIn = formatTimeWita(item.clock_in);
        const locName = getLocationName(item);
        const gpsStatus = (item.clock_in_lat && item.clock_in_lng) ? 'YA (TERVERIFIKASI)' : 'TIDAK';
        const photo = item.photo_url || '-';

        return [
          `"${item.attendance_date || selectedDate}"`,
          `"${item.staff_name}"`,
          `"${item.role || 'CREW'}"`,
          `"${locName !== '-' ? cleanLocationName(locName) : '-'}"`,
          `"${evaluated.shiftLabel}"`,
          `"${checkIn}"`,
          `"${evaluated.checkOutDisplay}"`,
          `"${evaluated.durationDisplay}"`,
          `"${evaluated.punctualityLabel}"`,
          `"${evaluated.statusDisplay}"`,
          `"${gpsStatus}"`,
          `"${photo}"`
        ].join(';');
      });

      const csvContent = 'sep=;\r\n' + [headers.join(';'), ...rows].join('\r\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Presensi_Harian_${locLabel}_${selectedDate}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingDaily(false);
    }
  };

  // Ekspor CSV Bulanan Cut-Off 26-25 (Rekap per Karyawan + Detail Harian per Karyawan)
  const handleDownloadMonthlyCSV = async (targetLocId: string = selectedLoc, customLocLabel?: string) => {
    setDownloadingMonthly(true);
    try {
      const { startDate, endDate, label: cutOffLabel } = cutOffRange;

      let query = supabase
        .from('staff_attendances')
        .select(`
          id,
          staff_name,
          role,
          shift,
          attendance_date,
          clock_in,
          clock_out,
          clock_in_lat,
          clock_in_lng,
          photo_url,
          location_id,
          locations(name)
        `)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)
        .order('attendance_date', { ascending: true })
        .order('clock_in', { ascending: true });

      if (targetLocId !== 'all') {
        query = query.eq('location_id', targetLocId);
      }

      const { data: monthData, error } = await query;
      if (error) throw error;

      if (!monthData || monthData.length === 0) {
        alert(`Tidak ada rekaman presensi untuk ${customLocLabel || 'pilihan ini'} pada periode ${cutOffLabel}.`);
        return;
      }

      // Ambil lembur yang sudah di-ACC pada periode cut-off 26-25
      let otQuery = supabase
        .from('overtime_requests')
        .select('staff_name, location_id, estimated_hours, status')
        .eq('status', 'APPROVED')
        .gte('request_date', startDate)
        .lte('request_date', endDate);

      if (targetLocId !== 'all') {
        otQuery = otQuery.eq('location_id', targetLocId);
      }
      const { data: otData } = await otQuery;

      const locLabel =
        customLocLabel ||
        (targetLocId === 'all'
          ? 'Semua_Lokasi'
          : `Outlet_${(locations.find((l) => String(l.id) === String(targetLocId))?.name || 'Cabang').replace(/\s+/g, '_')}`);

      // Kelompokkan per Karyawan
      const staffMap: Record<
        string,
        {
          staffName: string;
          role: string;
          outlets: Set<string>;
          uniqueDates: Set<string>;
          totalSessions: number;
          shift1Count: number;
          shift2Count: number;
          onTimeCount: number;
          lateCount: number;
          totalLateMinutes: number;
          forgotCheckoutCount: number;
          totalWorkMinutes: number;
          approvedOvertimeHours: number;
          logs: any[];
        }
      > = {};

      monthData.forEach((item) => {
        const rawName = (item.staff_name || 'Tanpa Nama').trim();
        const key = rawName.toLowerCase();
        const evaluated = evaluateAttendanceStatus(item);
        const locName = getLocationName(item);
        const cleanLoc = locName !== '-' ? cleanLocationName(locName) : '-';

        if (!staffMap[key]) {
          staffMap[key] = {
            staffName: rawName,
            role: item.role || 'CREW',
            outlets: new Set<string>(),
            uniqueDates: new Set<string>(),
            totalSessions: 0,
            shift1Count: 0,
            shift2Count: 0,
            onTimeCount: 0,
            lateCount: 0,
            totalLateMinutes: 0,
            forgotCheckoutCount: 0,
            totalWorkMinutes: 0,
            approvedOvertimeHours: 0,
            logs: []
          };
        }

        const st = staffMap[key];
        if (item.attendance_date) st.uniqueDates.add(item.attendance_date);
        if (cleanLoc !== '-') st.outlets.add(cleanLoc);
        st.totalSessions += 1;

        if (evaluated.effectiveShift === 'SHIFT_2') {
          st.shift2Count += 1;
        } else if (evaluated.effectiveShift === 'SHIFT_1' || evaluated.effectiveShift === 'FULL_DAY') {
          st.shift1Count += 1;
        }

        if (evaluated.isLate) {
          st.lateCount += 1;
          st.totalLateMinutes += evaluated.lateMinutes;
        } else {
          st.onTimeCount += 1;
        }

        if (evaluated.isForgotten) st.forgotCheckoutCount += 1;
        st.totalWorkMinutes += evaluated.workMinutes;
        st.logs.push({ ...item, _evaluated: evaluated, _cleanLoc: cleanLoc });
      });

      (otData || []).forEach((ot: any) => {
        const key = (ot.staff_name || '').trim().toLowerCase();
        if (staffMap[key]) {
          staffMap[key].approvedOvertimeHours += Number(ot.estimated_hours || 0);
        }
      });

      const sortedStaffList = Object.values(staffMap).sort((a, b) =>
        a.staffName.localeCompare(b.staffName)
      );

      const lines: string[] = [];
      lines.push(`"REKAP PRESENSI & PENGGAJIAN SDM BAKSO IBU"`);
      lines.push(`"Lokasi Outlet";"${locLabel.replace(/_/g, ' ')}"`);
      lines.push(`"Periode Cut-Off";"${cutOffLabel} (${startDate} s/d ${endDate})"`);
      lines.push(`"Aturan Jam Masuk";"Kru S1 (<13:00): 08:00 | Kru S2 (>=13:00): 16:00 | Leader: 12:00-20:00 | HR: 09:00-17:00 (Tol. 15 mnt)"`);
      lines.push('');

      // BAGIAN 1: RINGKASAN TOTAL HARI KERJA PER KARYAWAN
      lines.push(`"=== BAGIAN 1: RINGKASAN TOTAL HARI KERJA PER KARYAWAN ==="`);
      const summaryHeaders = [
        'No',
        'Nama Pegawai',
        'Peran / Jabatan',
        'Lokasi Outlet',
        'Total Hari Kerja (Hadir)',
        'Total Shift',
        'Shift 1 (< 13:00)',
        'Shift 2 (>= 13:00)',
        'Tepat Waktu',
        'Terlambat (Kali)',
        'Total Menit Terlambat',
        'Lupa Check-Out',
        'Total Durasi Kerja',
        'Lembur ACC (Jam)',
        'Gaji Pokok (Rp)',
        'Uang Makan / Transport (Rp)',
        'Upah Lembur (Rp)',
        'Potongan Terlambat (Rp)',
        'Total Diterima (Rp)'
      ];
      lines.push(summaryHeaders.join(';'));

      sortedStaffList.forEach((st, idx) => {
        lines.push(
          [
            `"${idx + 1}"`,
            `"${st.staffName}"`,
            `"${st.role}"`,
            `"${Array.from(st.outlets).join(', ') || '-'}"`,
            `"${st.uniqueDates.size}"`,
            `"${st.totalSessions}"`,
            `"${st.shift1Count}"`,
            `"${st.shift2Count}"`,
            `"${st.onTimeCount}"`,
            `"${st.lateCount}"`,
            `"${st.totalLateMinutes}"`,
            `"${st.forgotCheckoutCount}"`,
            `"${formatDurationText(st.totalWorkMinutes)}"`,
            `"${Math.round(st.approvedOvertimeHours * 10) / 10}"`,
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

      // BAGIAN 2: RINCIAN HARIAN DIKELOMPOKKAN PER KARYAWAN
      lines.push(`"=== BAGIAN 2: DETAIL KEHADIRAN HARIAN PER KARYAWAN ==="`);

      sortedStaffList.forEach((st, sIdx) => {
        const isSpecialSchedule =
          st.role.toUpperCase().includes('LEADER') || st.role.toUpperCase() === 'HR';
        const breakdownNote = isSpecialSchedule
          ? `Jadwal Khusus ${st.role.toUpperCase()}, ${st.lateCount}x Terlambat`
          : `${st.shift1Count} Shift 1, ${st.shift2Count} Shift 2, ${st.lateCount}x Terlambat`;

        lines.push('');
        lines.push(
          `"${sIdx + 1}. ${st.staffName.toUpperCase()} (${st.role}) - Total Hadir: ${st.uniqueDates.size} Hari (${breakdownNote})"`
        );

        const detailHeaders = [
          'Hari ke-',
          'Tanggal Presensi',
          'Hari',
          'Lokasi Outlet',
          'Shift / Jadwal',
          'Jam Masuk (Check-In)',
          'Jam Pulang (Check-Out)',
          'Durasi Kerja',
          'Kedisiplinan',
          'Status Presensi',
          'Titik GPS',
          'Link Foto Selfie'
        ];
        lines.push(detailHeaders.join(';'));

        const sortedLogs = [...st.logs].sort((a, b) => {
          const dCmp = (a.attendance_date || '').localeCompare(b.attendance_date || '');
          if (dCmp !== 0) return dCmp;
          return (a.clock_in || '').localeCompare(b.clock_in || '');
        });

        sortedLogs.forEach((item, dIdx) => {
          const evaluated = item._evaluated;
          const checkIn = formatTimeWita(item.clock_in);
          const gpsStatus = item.clock_in_lat && item.clock_in_lng ? 'YA' : 'TIDAK';
          const photo = item.photo_url || '-';
          const dayName = new Intl.DateTimeFormat('id-ID', { weekday: 'long' }).format(
            new Date(`${item.attendance_date}T00:00:00`)
          );

          lines.push(
            [
              `"${dIdx + 1}"`,
              `"${item.attendance_date}"`,
              `"${dayName}"`,
              `"${item._cleanLoc}"`,
              `"${evaluated.shiftLabel}"`,
              `"${checkIn}"`,
              `"${evaluated.checkOutDisplay}"`,
              `"${evaluated.durationDisplay}"`,
              `"${evaluated.punctualityLabel}"`,
              `"${evaluated.statusDisplay}"`,
              `"${gpsStatus}"`,
              `"${photo}"`
            ].join(';')
          );
        });
      });

      const csvContent = 'sep=;\r\n' + lines.join('\r\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Presensi_Bulanan_SDM_${locLabel}_${startDate}_sd_${endDate}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      alert(`Gagal mengekspor data bulanan: ${err.message}`);
    } finally {
      setDownloadingMonthly(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* 1. Monitoring Outlet */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {outletAttendanceCards.map((card) => (
          <div key={card.id} className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600" />
                <span className="font-black text-xs text-slate-800 uppercase tracking-wider">
                  {cleanLocationName(card.name)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">LEADER SHIFT:</span>
              {card.leaderName ? (
                <span className="flex items-center gap-1 px-2.5 py-1 bg-indigo-50 text-indigo-700 font-extrabold text-xs rounded-xl">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {card.leaderName}
                </span>
              ) : (
                <span className="text-slate-400 font-bold text-xs">Belum Ada Leader</span>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                PETUGAS DI TEMPAT ({card.staffList.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {card.staffList.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">Belum ada kru check-in</span>
                ) : (
                  card.staffList.map((name, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1"
                    >
                      <Users className="w-3 h-3 text-slate-400" />
                      {name}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 2. Statistik Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
              TOTAL KARYAWAN AKTIF
            </span>
            <span className="text-2xl font-black text-slate-900 mt-1 block">
              {totalActiveStaff} <span className="text-xs font-semibold text-slate-400">Orang</span>
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
              HADIR HARI INI
            </span>
            <span className="text-2xl font-black text-emerald-600 mt-1 block">
              {totalHadirHariIni} <span className="text-xs font-semibold text-slate-400">Presensi</span>
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
              CAKUPAN OUTLET
            </span>
            <span className="text-2xl font-black text-blue-600 mt-1 block">
              {totalOutletCount} <span className="text-xs font-semibold text-slate-400">Lokasi</span>
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Panel Administrasi Presensi & Database */}
      <div className="bg-white rounded-3xl border border-slate-100 p-6 sm:p-8 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-slate-100 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/20">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                Administrasi & Presensi SDM
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Cut-Off: <b className="text-indigo-700">{cutOffRange.label}</b> • S1 (08:00) • S2 (≥13:00, 16:00) • Leader (12:00) • HR (09:00)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadDailyCSV}
              disabled={downloadingDaily || attendances.length === 0}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingDaily ? 'Mengekspor...' : 'Unduh Harian'}</span>
            </button>

            {perintisLoc && (
              <button
                type="button"
                onClick={() => handleDownloadMonthlyCSV(String(perintisLoc.id), 'Outlet_Perintis')}
                disabled={downloadingMonthly}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Bulanan Perintis</span>
              </button>
            )}

            {btpLoc && (
              <button
                type="button"
                onClick={() => handleDownloadMonthlyCSV(String(btpLoc.id), 'Outlet_BTP')}
                disabled={downloadingMonthly}
                className="px-3 py-2 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Bulanan BTP</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleDownloadMonthlyCSV(selectedLoc)}
              disabled={downloadingMonthly}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{downloadingMonthly ? 'Menyiapkan...' : selectedLoc === 'all' ? 'Bulanan Semua (.CSV)' : 'Unduh Bulanan (.CSV)'}</span>
            </button>

            <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-600">
              <button
                type="button"
                onClick={() => setActiveSubTab('log')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeSubTab === 'log' ? 'bg-white text-indigo-700 shadow-xs' : 'hover:text-slate-900'
                }`}
              >
                Log Presensi
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('database')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeSubTab === 'database' ? 'bg-white text-indigo-700 shadow-xs' : 'hover:text-slate-900'
                }`}
              >
                Database Pegawai
              </button>
            </div>
          </div>
        </div>

        {/* SUBTAB 1: LOG PRESENSI */}
        {activeSubTab === 'log' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
              <div className="flex flex-wrap items-center gap-2.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-1">Tanggal Harian:</span>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-1">
                    Periode Cut-Off (26 – 25):
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-pointer"
                      title="Bulan Sebelumnya"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 cursor-pointer"
                      title="Bulan Berikutnya"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-1">Filter Outlet:</span>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <select
                      value={selectedLoc}
                      onChange={(e) => setSelectedLoc(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                    >
                      <option value="all">Semua Lokasi</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {cleanLocationName(loc.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="self-end pb-0.5">
                <button
                  type="button"
                  onClick={fetchAttendanceData}
                  className="p-2 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-100 transition-all cursor-pointer"
                  title="Segarkan Data"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider bg-slate-50/60">
                      <th className="py-3 px-3 text-center">FOTO</th>
                      <th className="py-3 px-4">NAMA PEGAWAI</th>
                      <th className="py-3 px-3">PERAN</th>
                      <th className="py-3 px-3">LOKASI OUTLET</th>
                      <th className="py-3 px-3">SHIFT / JADWAL</th>
                      <th className="py-3 px-3 text-emerald-600 font-black">CHECK-IN</th>
                      <th className="py-3 px-3 text-rose-500 font-black">CHECK-OUT</th>
                      <th className="py-3 px-3 text-center">TITIK GPS</th>
                      <th className="py-3 px-4 text-right">DURASI KERJA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold">
                    {loading ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-400 font-bold">
                          Memuat log presensi...
                        </td>
                      </tr>
                    ) : attendances.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-400 font-bold bg-slate-50/50">
                          Tidak ada rekaman presensi pada tanggal {selectedDate}.
                        </td>
                      </tr>
                    ) : (
                      attendances.map((row) => {
                        const evaluated = evaluateAttendanceStatus(row);
                        const inTime = formatTimeWita(row.clock_in);
                        const isLeader = (row.role || '').toUpperCase().includes('LEADER');
                        const hasGps = row.clock_in_lat && row.clock_in_lng;
                        const locName = getLocationName(row);

                        return (
                          <tr key={row.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3 px-3 text-center">
                              {row.photo_url ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhoto({ url: row.photo_url, name: row.staff_name })}
                                  className="group relative inline-block focus:outline-none cursor-pointer"
                                  title="Klik untuk melihat foto selfie"
                                >
                                  <img
                                    src={row.photo_url}
                                    alt={row.staff_name}
                                    className="w-8 h-8 rounded-full object-cover border-2 border-indigo-200 group-hover:scale-110 group-hover:border-indigo-600 transition-all shadow-xs"
                                  />
                                </button>
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                                  <Camera className="w-3.5 h-3.5" />
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 font-extrabold text-slate-900">
                              {row.staff_name}
                            </td>
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                isLeader ? 'bg-purple-50 text-purple-700' : 'bg-slate-100 text-slate-600'
                              }`}>
                                {row.role || 'CREW'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-600">
                              {locName !== '-' ? cleanLocationName(locName) : '-'}
                            </td>
                            <td className="py-3 px-3 font-bold text-indigo-700">
                              {evaluated.shiftLabel}
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-black text-emerald-600 block">{inTime}</span>
                              {evaluated.isLate && (
                                <span className="text-[9px] font-black text-rose-600">
                                  Telat {evaluated.lateMinutes}m
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {evaluated.isForgotten ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 font-black text-[10px] border border-rose-200">
                                  <AlertCircle className="w-3 h-3" />
                                  Lupa Check-Out
                                </span>
                              ) : (
                                <span className="font-black text-slate-700">
                                  {evaluated.checkOutDisplay}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {hasGps ? (
                                <a
                                  href={`https://www.google.com/maps?q=${row.clock_in_lat},${row.clock_in_lng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-[10px] font-bold transition-colors"
                                  title="Lihat GPS Maps"
                                >
                                  <span>Maps</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className={`py-3 px-4 text-right font-black ${
                              evaluated.isForgotten ? 'text-amber-600' : 'text-slate-800'
                            }`}>
                              {evaluated.durationDisplay}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SUBTAB 2: DATABASE PEGAWAI */}
        {activeSubTab === 'database' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center bg-slate-50 p-3 rounded-2xl border border-slate-100">
              <span className="text-xs font-bold text-slate-600">
                Total Pegawai: <b className="text-slate-900">{staffProfiles.length}</b> ({totalActiveStaff} Aktif)
              </span>

              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Tambah Pegawai</span>
              </button>
            </div>

            <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto max-h-[34rem] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider bg-slate-50/60 sticky top-0 z-10">
                      <th className="py-3 px-4 min-w-[180px]">Nama Lengkap</th>
                      <th className="py-3 px-3">Nama Panggilan</th>
                      <th className="py-3 px-3">Peran / Jabatan</th>
                      <th className="py-3 px-3">Penempatan Utama</th>
                      <th className="py-3 px-3 text-center">Status Akun</th>
                      {canManageAccounts && <th className="py-3 px-3">Akun Login</th>}
                      <th className="py-3 px-4 text-center w-28">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold">
                    {staffProfiles.map((p) => {
                      const primaryLoc = locations.find((l) => l.id === p.primary_location_id);
                      const isActive = p.is_active !== false;

                      return (
                        <tr 
                          key={p.id} 
                          className={`hover:bg-slate-50/50 transition-colors ${!isActive ? 'bg-slate-50/40 opacity-60' : ''}`}
                        >
                          <td className="py-3 px-4 font-bold text-slate-900">
                            {p.full_name || '-'}
                          </td>
                          <td className="py-3 px-3 text-indigo-700 font-black">
                            {p.nickname}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-slate-100 text-slate-700">
                              {p.role || 'CREW'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-semibold">
                            {primaryLoc ? cleanLocationName(primaryLoc.name) : 'Semua Cabang'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}>
                              {isActive ? 'Aktif' : 'Non-Aktif'}
                            </span>
                          </td>
                          {canManageAccounts && (
                            <td className="py-3 px-3">
                              {(() => {
                                const acc = accountsByStaff[p.id];
                                const busy = accountBusyId === p.id;
                                if (!acc) {
                                  return isActive ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleCreateAccount(p)}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[10px] font-black disabled:opacity-40 cursor-pointer"
                                    >
                                      {busy ? 'Membuat...' : '+ Buat Akun'}
                                    </button>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  );
                                }
                                return (
                                  <div className="flex items-center gap-2">
                                    <div>
                                      <div className="font-black text-slate-800">{acc.username}</div>
                                      <div className={`text-[10px] font-bold ${
                                        !acc.is_active ? 'text-rose-500' : acc.must_change_pin ? 'text-amber-600' : 'text-emerald-600'
                                      }`}>
                                        {!acc.is_active ? 'Nonaktif' : acc.must_change_pin ? 'Belum ganti PIN' : 'Aktif'}
                                      </div>
                                    </div>
                                    {acc.is_active && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleResetPin(p, acc)}
                                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                                        title="Reset PIN"
                                      >
                                        <KeyRound className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                          )}
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(p)}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Pegawai"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleStaffStatus(p)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isActive 
                                    ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50' 
                                    : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                                }`}
                                title={isActive ? "Nonaktifkan Pegawai (Resign)" : "Aktifkan Kembali Pegawai"}
                              >
                                {isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL POPUP: TAMBAH & EDIT PEGAWAI */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
                  {modalMode === 'create' ? <UserPlus className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
                </div>
                <h3 className="text-sm font-black text-slate-900">
                  {modalMode === 'create' ? 'Tambah Pegawai Baru' : 'Edit Data Pegawai'}
                </h3>
              </div>
              <button 
                onClick={() => setShowStaffModal(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {staffMessage && (
              <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                staffMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
              }`}>
                {staffMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />}
                <span>{staffMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveStaffForm} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                  Nama Lengkap (KTP)
                </label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="Contoh: Muhammad Wahyu Taniatta"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                  Nama Panggilan (Di Presensi & Slip)
                </label>
                <input
                  type="text"
                  required
                  value={formNickname}
                  onChange={(e) => setFormNickname(e.target.value)}
                  placeholder="Contoh: Wahyu"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-600 uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                    Jabatan / Peran
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none"
                  >
                    {JABATAN_OPTIONS.map((j) => (
                      <option key={j} value={j}>{j}</option>
                    ))}
                    {!JABATAN_OPTIONS.includes(formRole) && (
                      <option value={formRole}>{formRole} (perlu diganti)</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                    Penempatan Utama
                  </label>
                  <select
                    value={formLocationId}
                    onChange={(e) => setFormLocationId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none"
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {cleanLocationName(loc.name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                  Status Akun
                </label>
                <select
                  value={formIsActive ? 'true' : 'false'}
                  onChange={(e) => setFormIsActive(e.target.value === 'true')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none"
                >
                  <option value="true">Aktif Bekerja</option>
                  <option value="false">Nonaktif (Resign / Keluar)</option>
                </select>
              </div>

              {modalMode === 'create' && canManageAccounts && (
                <label className="flex items-start gap-2 p-3 bg-indigo-50/60 border border-indigo-100 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formCreateAccount}
                    onChange={(e) => setFormCreateAccount(e.target.checked)}
                    className="mt-0.5 accent-indigo-600"
                  />
                  <span className="text-[11px] font-bold text-slate-700 leading-snug">
                    Buatkan akun login
                    <span className="block font-medium text-slate-500">
                      ID Akun dan PIN sementara akan tampil setelah disimpan.
                    </span>
                  </span>
                </label>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="w-1/3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="w-2/3 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-md shadow-indigo-600/20 transition-all disabled:opacity-40 cursor-pointer"
                >
                  {savingStaff ? 'Menyimpan...' : (modalMode === 'create' ? 'Simpan Pegawai' : 'Perbarui Pegawai')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ID AKUN & PIN SEMENTARA (TAMPIL SEKALI) */}
      {pinResult && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <KeyRound className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-black text-slate-900">Akun Login {pinResult.name}</h3>
            </div>
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-3">
              <div>
                <span className="block text-[10px] font-black uppercase text-slate-400">ID Akun</span>
                <span className="text-lg font-black text-slate-900">{pinResult.username}</span>
              </div>
              <div>
                <span className="block text-[10px] font-black uppercase text-slate-400">PIN Sementara</span>
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-black tracking-[0.35em] text-indigo-700">{pinResult.pin}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(`ID: ${pinResult.username} | PIN: ${pinResult.pin}`);
                        setPinCopied(true);
                      } catch {
                        setPinCopied(false);
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-600 cursor-pointer"
                  >
                    {pinCopied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {pinCopied ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[11px] font-medium text-slate-500 leading-snug">
              PIN ini hanya ditampilkan sekali. Berikan langsung ke pegawai, jangan lewat grup.
              Pegawai wajib membuat PIN sendiri saat login pertama.
            </p>
            <button
              type="button"
              onClick={() => setPinResult(null)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl cursor-pointer"
            >
              Sudah dicatat, tutup
            </button>
          </div>
        </div>
      )}

      {/* MODAL POPUP LIHAT FOTO LENGKAP */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h4 className="text-sm font-black text-slate-900">{previewPhoto.name}</h4>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Bukti Foto Masuk Shift</p>
              </div>
              <button 
                onClick={() => setPreviewPhoto(null)} 
                className="p-1 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden aspect-4/3 bg-black">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.name}
                className="w-full h-full object-cover"
              />
            </div>

            <button
              onClick={() => setPreviewPhoto(null)}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}