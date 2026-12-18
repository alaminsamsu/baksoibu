'use client';

// =====================================================================
// app/pos/page.tsx — Layar utama tablet outlet
// Dua pintu: ABSEN (tap nama + selfie, tanpa PIN) dan KASIR (ID + PIN kasir/leader).
// =====================================================================

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { posSupabase, POS_DEVICE_KEY, getPosDevice, type PosDevice } from '@/lib/posClient';
import { Camera, ShoppingBag, Wifi, WifiOff, Store, Settings2 } from 'lucide-react';

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export default function PosHomePage() {
  const router = useRouter();
  const [device, setDevice] = useState<PosDevice | null>(null);
  const [ready, setReady] = useState(false);
  const now = useClock();
  const online = useOnline();

  useEffect(() => {
    const d = getPosDevice();
    posSupabase.auth.getSession().then(({ data }) => {
      if (!d || !data.session) {
        router.replace('/pos/setup');
        return;
      }
      setDevice(d);
      setReady(true);
    });
  }, [router]);

  const releaseDevice = async () => {
    const typed = prompt(`Ketik kode perangkat (${device?.code}) untuk melepas tablet ini dari mode outlet:`);
    if (!typed || typed.trim().toUpperCase() !== device?.code) return;
    await posSupabase.auth.signOut();
    localStorage.removeItem(POS_DEVICE_KEY);
    router.replace('/pos/setup');
  };

  if (!ready || !device) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs font-bold text-slate-400">
        Menyiapkan tablet...
      </div>
    );
  }

  const time = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(now);
  const date = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(now);

  return (
    <div className="min-h-screen bg-[#f8f9fd] font-sans text-slate-800 flex flex-col">
      {/* Bar atas */}
      <header className="bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Bakso Ibu" className="w-11 h-11 object-contain" />
          <div>
            <div className="text-base font-black text-slate-900 flex items-center gap-1.5">
              <Store className="w-4 h-4 text-[#5252ea]" /> {device.location_name}
            </div>
            <div className="text-[11px] font-bold text-slate-400">{device.name} · {device.code}</div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black ${
              online ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {online ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            {online ? 'Online' : 'Offline'}
          </span>
          <div className="text-right">
            <div className="text-xl font-black text-slate-900 tabular-nums">{time}</div>
            <div className="text-[11px] font-bold text-slate-400">{date}</div>
          </div>
        </div>
      </header>

      {/* Dua pintu */}
      <main className="flex-1 p-6 grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl w-full mx-auto content-center">
        <button
          type="button"
          onClick={() => router.push('/pos/absen')}
          className="bg-white rounded-3xl border-2 border-slate-100 hover:border-[#5252ea] p-10 text-left shadow-sm transition-all active:scale-[0.99]"
        >
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-[#5252ea] flex items-center justify-center mb-6">
            <Camera className="w-8 h-8" />
          </div>
          <div className="text-3xl font-black text-slate-900">Absen</div>
          <p className="text-sm font-semibold text-slate-400 mt-2">
            Tap nama, pilih shift, lalu selfie. Untuk semua crew.
          </p>
        </button>

        <button
          type="button"
          onClick={() => router.push('/pos/kasir')}
          className="bg-[#5252ea] rounded-3xl border-2 border-[#5252ea] hover:bg-[#4343d6] p-10 text-left shadow-md transition-all active:scale-[0.99]"
        >
          <div className="w-16 h-16 rounded-2xl bg-white/15 text-white flex items-center justify-center mb-6">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <div className="text-3xl font-black text-white">Kasir</div>
          <p className="text-sm font-semibold text-indigo-100 mt-2">
            Masuk dengan ID + PIN kasir atau leader.
          </p>
        </button>
      </main>

      <footer className="px-6 pb-4 flex justify-end">
        <button
          type="button"
          onClick={releaseDevice}
          className="flex items-center gap-1 text-[11px] font-bold text-slate-300 hover:text-slate-500"
        >
          <Settings2 className="w-3.5 h-3.5" /> Lepas tablet
        </button>
      </footer>
    </div>
  );
}