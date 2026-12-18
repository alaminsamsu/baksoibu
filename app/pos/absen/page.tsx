'use client';

// =====================================================================
// app/pos/absen/page.tsx — Absen di tablet outlet
// Alur: tap nama → pilih shift → selfie → selesai. Tanpa ID/PIN.
// Absen pulang: tap nama → Absen Pulang.
// Data masuk ke tabel staff_attendances yang sama dengan rekap HR.
// =====================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, getPosDevice, type PosDevice } from '@/lib/posClient';
import { ArrowLeft, Camera, CheckCircle2, AlertCircle, LogOut, X, RefreshCw } from 'lucide-react';

type Staff = { id: string; nickname: string; full_name: string; role: string };
type Shift = { code: string; name: string; start_time: string; end_time: string; late_tolerance_min: number; for_roles: string[] };
type Attendance = {
  id: string;
  staff_profile_id: string | null;
  staff_name: string;
  attendance_date: string;
  shift: string;
  clock_in: string | null;
  clock_out: string | null;
};

const TZ = 'Asia/Makassar';

function todayWita() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}
function minutesNowWita() {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date())
    .split(':')
    .map((x) => parseInt(x, 10));
  return h * 60 + m;
}
function toMinutes(t: string) {
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
}
function fmtTime(iso: string | null) {
  if (!iso) return '--:--';
  return new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

// Shift yang jam mulainya paling dekat dengan sekarang
function suggestShift(shifts: Shift[]) {
  const now = minutesNowWita();
  let best: Shift | null = null;
  let bestDiff = Infinity;
  for (const s of shifts) {
    const diff = Math.abs(toMinutes(s.start_time) - now);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best?.code ?? shifts[0]?.code ?? '';
}

export default function PosAbsenPage() {
  const router = useRouter();
  const [device, setDevice] = useState<PosDevice | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // modal
  const [selected, setSelected] = useState<Staff | null>(null);
  const [shiftCode, setShiftCode] = useState('');
  const [step, setStep] = useState<'pilih' | 'kamera' | 'menyimpan' | 'selesai'>('pilih');
  const [result, setResult] = useState<{ ok: boolean; text: string; sub?: string } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const load = useCallback(async (dev: PosDevice) => {
    setLoading(true);
    setLoadError(null);
    const today = todayWita();
    const [staffRes, shiftRes, attRes] = await Promise.all([
      posSupabase
        .from('staff_profiles')
        .select('id, nickname, full_name, role')
        .eq('primary_location_id', dev.location_id)
        .eq('is_active', true)
        .order('nickname'),
      posSupabase.from('attendance_shifts').select('*').eq('is_active', true).order('sort_order'),
      posSupabase
        .from('staff_attendances')
        .select('id, staff_profile_id, staff_name, attendance_date, shift, clock_in, clock_out')
        .eq('location_id', dev.location_id)
        .or(`attendance_date.eq.${today},clock_out.is.null`)
        .order('created_at', { ascending: false }),
    ]);
    if (staffRes.error || shiftRes.error || attRes.error) {
      console.error(staffRes.error || shiftRes.error || attRes.error);
      setLoadError('Gagal memuat data. Periksa internet lalu tekan Muat Ulang.');
    }
    setStaff((staffRes.data as Staff[]) ?? []);
    setShifts((shiftRes.data as Shift[]) ?? []);
    setRecords((attRes.data as Attendance[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const d = getPosDevice();
    posSupabase.auth.getSession().then(({ data }) => {
      if (!d || !data.session) {
        router.replace('/pos/setup');
        return;
      }
      setDevice(d);
      load(d);
    });
  }, [router, load]);

  const today = todayWita();

  // Status absen seseorang hari ini
  const statusOf = (s: Staff) => {
    const mine = records.filter(
      (r) => r.staff_profile_id === s.id || r.staff_name.trim().toUpperCase() === s.nickname.trim().toUpperCase()
    );
    const open = mine.find((r) => !r.clock_out && r.attendance_date === today);
    const done = mine.find((r) => r.clock_out && r.attendance_date === today);
    return { open, done };
  };

  const shiftsFor = (s: Staff) => {
    const role = String(s.role || '').toUpperCase();
    const list = shifts.filter((x) => x.for_roles.map((r) => r.toUpperCase()).includes(role));
    return list.length ? list : shifts.filter((x) => x.code !== 'KANTOR');
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const closeModal = () => {
    stopCamera();
    setSelected(null);
    setResult(null);
    setStep('pilih');
  };

  const openStaff = (s: Staff) => {
    setSelected(s);
    setResult(null);
    setStep('pilih');
    setShiftCode(suggestShift(shiftsFor(s)));
  };

  const startCamera = async () => {
    setStep('kamera');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setStep('pilih');
      setResult({ ok: false, text: 'Kamera tidak bisa dibuka. Izinkan akses kamera di browser tablet.' });
    }
  };

  const capturePhoto = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const video = videoRef.current;
      if (!video) return reject(new Error('Kamera tidak aktif'));
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Gagal memproses foto'));
      ctx.drawImage(video, 0, 0, 480, 360);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal memproses foto'))), 'image/jpeg', 0.6);
    });

  const handleClockIn = async () => {
    if (!selected || !device) return;
    if (!navigator.onLine) {
      setResult({ ok: false, text: 'Tablet sedang offline. Sambungkan internet lalu coba lagi.' });
      return;
    }
    try {
      const photo = await capturePhoto();
      stopCamera();
      setStep('menyimpan');

      const fileName = `${today}_${selected.nickname}_${Date.now()}.jpg`;
      const { error: upErr } = await posSupabase.storage
        .from('attendance-photos')
        .upload(fileName, photo, { contentType: 'image/jpeg' });
      if (upErr) throw new Error(`Gagal upload selfie: ${upErr.message}`);
      const { data: pub } = posSupabase.storage.from('attendance-photos').getPublicUrl(fileName);

      const clockIn = new Date().toISOString();
      const { data, error } = await posSupabase
        .from('staff_attendances')
        .insert({
          staff_profile_id: selected.id,
          staff_name: selected.nickname,
          role: selected.role,
          location_id: device.location_id,
          attendance_date: today,
          shift: shiftCode,
          clock_in: clockIn,
          photo_url: pub.publicUrl,
          device_id: device.id,
          source: 'POS',
        })
        .select('id, staff_profile_id, staff_name, attendance_date, shift, clock_in, clock_out')
        .single();
      if (error) {
        if (error.code === '23505') throw new Error('Nama ini sudah absen masuk hari ini.');
        throw error;
      }
      setRecords((prev) => [data as Attendance, ...prev]);

      const sh = shifts.find((x) => x.code === shiftCode);
      const late = sh ? minutesNowWita() - (toMinutes(sh.start_time) + sh.late_tolerance_min) : 0;
      setResult({
        ok: true,
        text: `Absen masuk berhasil · ${fmtTime(clockIn)} WITA`,
        sub: late > 0 ? `Terlambat ${late} menit dari ${sh?.name}` : `Tepat waktu · ${sh?.name ?? ''}`,
      });
      setStep('selesai');
      setTimeout(closeModal, 4000);
    } catch (err: any) {
      setStep('pilih');
      setResult({ ok: false, text: err.message || 'Gagal absen masuk.' });
    }
  };

  const handleClockOut = async (rec: Attendance) => {
    setStep('menyimpan');
    try {
      const clockOut = new Date().toISOString();
      const { error } = await posSupabase.from('staff_attendances').update({ clock_out: clockOut }).eq('id', rec.id);
      if (error) throw error;
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? { ...r, clock_out: clockOut } : r)));
      setResult({ ok: true, text: `Absen pulang berhasil · ${fmtTime(clockOut)} WITA`, sub: 'Terima kasih, hati-hati di jalan 🙏' });
      setStep('selesai');
      setTimeout(closeModal, 4000);
    } catch (err: any) {
      setStep('pilih');
      setResult({ ok: false, text: err.message || 'Gagal absen pulang.' });
    }
  };

  // Sambungkan kamera ke layar setelah tampilan kamera muncul
  useEffect(() => {
    if (step === 'kamera' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  });

  useEffect(() => () => stopCamera(), []);

  const selStatus = selected ? statusOf(selected) : null;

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
          <div className="text-lg font-black text-slate-900">Absen · {device?.location_name}</div>
          <div className="text-xs font-bold text-slate-400">Tap nama kamu</div>
        </div>
        <button
          type="button"
          onClick={() => device && load(device)}
          className="flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-slate-900"
        >
          <RefreshCw className="w-4 h-4" /> Muat Ulang
        </button>
      </header>

      <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
        {loadError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-sm font-bold text-red-600">
            <AlertCircle className="w-4 h-4" /> {loadError}
          </div>
        )}
        {loading ? (
          <div className="text-center text-sm font-bold text-slate-400 py-20">Memuat daftar pegawai...</div>
        ) : staff.length === 0 ? (
          <div className="text-center text-sm font-bold text-slate-400 py-20">
            Belum ada pegawai aktif di outlet ini. Hubungi HR.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {staff.map((s) => {
              const st = statusOf(s);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openStaff(s)}
                  className={`rounded-3xl border-2 p-5 text-left transition-all active:scale-[0.98] ${
                    st.open
                      ? 'bg-emerald-50 border-emerald-200'
                      : st.done
                      ? 'bg-slate-100 border-slate-200'
                      : 'bg-white border-slate-100 hover:border-[#5252ea]'
                  }`}
                >
                  <div className="text-xl font-black text-slate-900 truncate">{s.nickname}</div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase">{s.role}</div>
                  <div className="mt-3 text-xs font-black">
                    {st.open ? (
                      <span className="text-emerald-700">Masuk {fmtTime(st.open.clock_in)}</span>
                    ) : st.done ? (
                      <span className="text-slate-500">Pulang {fmtTime(st.done.clock_out)}</span>
                    ) : (
                      <span className="text-slate-300">Belum absen</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal absen */}
      {selected && selStatus && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg p-6 space-y-5 relative">
            {step !== 'menyimpan' && (
              <button type="button" onClick={closeModal} className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            )}

            <div>
              <div className="text-2xl font-black text-slate-900">{selected.nickname}</div>
              <div className="text-xs font-bold text-slate-400">{selected.full_name} · {selected.role}</div>
            </div>

            {result && (
              <div
                className={`p-4 rounded-2xl flex items-start gap-3 ${
                  result.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
                }`}
              >
                {result.ok ? <CheckCircle2 className="w-6 h-6 shrink-0" /> : <AlertCircle className="w-6 h-6 shrink-0" />}
                <div>
                  <div className="text-base font-black">{result.text}</div>
                  {result.sub && <div className="text-sm font-bold opacity-80">{result.sub}</div>}
                </div>
              </div>
            )}

            {step === 'menyimpan' && <div className="text-center py-6 text-sm font-black text-slate-500">Menyimpan...</div>}

            {step === 'pilih' && (
              <>
                {selStatus.open ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-slate-50 rounded-2xl text-sm font-bold text-slate-600">
                      Masuk jam <b className="text-slate-900">{fmtTime(selStatus.open.clock_in)}</b> ·{' '}
                      {shifts.find((x) => x.code === selStatus.open!.shift)?.name ?? selStatus.open.shift}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleClockOut(selStatus.open!)}
                      className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-lg font-black flex items-center justify-center gap-2"
                    >
                      <LogOut className="w-5 h-5" /> Absen Pulang
                    </button>
                  </div>
                ) : selStatus.done ? (
                  <div className="p-4 bg-slate-50 rounded-2xl text-sm font-bold text-slate-600">
                    Sudah absen hari ini: masuk {fmtTime(selStatus.done.clock_in)}, pulang {fmtTime(selStatus.done.clock_out)}.
                    Kalau ada kesalahan, hubungi HR.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="text-xs font-black text-slate-400 uppercase tracking-wider">Pilih shift</div>
                    <div className="grid grid-cols-1 gap-2">
                      {shiftsFor(selected).map((sh) => (
                        <button
                          key={sh.code}
                          type="button"
                          onClick={() => setShiftCode(sh.code)}
                          className={`py-3.5 px-4 rounded-2xl border-2 flex items-center justify-between text-base font-black ${
                            shiftCode === sh.code
                              ? 'border-[#5252ea] bg-indigo-50 text-[#5252ea]'
                              : 'border-slate-100 text-slate-700'
                          }`}
                        >
                          <span>{sh.name}</span>
                          <span className="text-sm font-bold opacity-70">
                            {sh.start_time.slice(0, 5)}–{sh.end_time.slice(0, 5)}
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={!shiftCode}
                      onClick={startCamera}
                      className="w-full py-4 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white rounded-2xl text-lg font-black flex items-center justify-center gap-2"
                    >
                      <Camera className="w-5 h-5" /> Lanjut Selfie
                    </button>
                  </div>
                )}
              </>
            )}

            {step === 'kamera' && (
              <div className="space-y-4">
                <div className="rounded-2xl overflow-hidden bg-black aspect-[4/3]">
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover -scale-x-100" />
                </div>
                <button
                  type="button"
                  onClick={handleClockIn}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-lg font-black flex items-center justify-center gap-2"
                >
                  <Camera className="w-5 h-5" /> Ambil Foto & Absen Masuk
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}