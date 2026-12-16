'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { 
  Store, 
  UserCheck, 
  BarChart3, 
  Briefcase, 
  Users, 
  Crown, 
  ShieldCheck, 
  User, 
  Lock, 
  ArrowRight,
  AlertCircle,
  MapPin
} from 'lucide-react';

type RoleTab = 'outlet' | 'leader' | 'produksi' | 'admin' | 'hr' | 'owner';

// Login lewat server (app/api/auth/login/route.ts), lalu simpan sesi Supabase Auth
async function signInViaServer(payload: Record<string, string>) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || 'Gagal masuk ke sistem.');
  }
  const { error } = await supabase.auth.setSession(json.session);
  if (error) {
    throw new Error('Gagal menyimpan sesi login. Coba lagi.');
  }
  return json as { user: any };
}

export default function LoginPage() {
  const router = useRouter();
  const [locations, setLocations] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<RoleTab>('outlet');

  // Form State untuk Tab Outlet (Crew & Kasir - akun dan PIN pribadi)
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [crewUsername, setCrewUsername] = useState('');
  const [crewPin, setCrewPin] = useState('');

  // Form State untuk Tab Terproteksi Password (Leader, Produksi, Admin, HR, Owner)
  const [username, setUsername] = useState('');
  const [pinCode, setPinCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const fetchLocations = async () => {
      const { data } = await supabase.from('locations').select('*').order('name');
      if (data && data.length > 0) {
        setLocations(data);
        setSelectedLocationId(data[0].id);
      }
    };
    fetchLocations();
  }, []);

  const handleTabChange = (tab: RoleTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
    setPinCode('');

    if (tab === 'leader') setUsername('leader');
    else if (tab === 'produksi') setUsername('produksi');
    else if (tab === 'admin') setUsername('admin');
    else if (tab === 'hr') setUsername('hr');
    else if (tab === 'owner') setUsername('owner');
    else setUsername('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      // 1. LOGIN CREW & KASIR (OUTLET) - ID AKUN + PIN PRIBADI
      if (activeTab === 'outlet') {
        if (!crewUsername.trim()) {
          throw new Error('Silakan isi ID Akun Anda.');
        }
        if (!crewPin.trim()) {
          throw new Error('Silakan masukkan PIN Anda.');
        }

        const { user } = await signInViaServer({
          username: crewUsername.trim().toLowerCase(),
          pin: crewPin.trim(),
        });

        if (!user.location_id) {
          await supabase.auth.signOut();
          throw new Error('Akun Anda belum terhubung ke outlet. Hubungi Leader atau HR.');
        }

        const activeLoc = locations.find((l) => l.id === user.location_id);
        const displayName = user.full_name || user.username;
        // Peran mengikuti jabatan di Database Pegawai.
        // KASIR tetap 'KASIR' (akses rekap kas seperti sekarang); KITCHEN / RUNNER / CREW tetap 'CREW'.
        const position = String(user.position || '').toUpperCase();
        const outletRole = position === 'KASIR' ? 'KASIR' : position === 'LEADER' ? 'LEADER' : 'CREW';

        const sessionData = {
          id: user.location_id, // tetap seperti format lama: id = outlet
          user_id: user.id,
          username: displayName,
          active_staff_name: displayName,
          role: outletRole,
          position: position || null,
          account_role: String(user.role || '').toUpperCase(),
          location_id: user.location_id,
          location_name: activeLoc ? activeLoc.name : 'Outlet Cabang',
          must_change_pin: !!user.must_change_pin
        };

        localStorage.setItem('baksoibu_active_staff', JSON.stringify(sessionData));
        setCrewPin('');

        if (user.must_change_pin) {
          router.push('/dashboard/ganti-pin');
          return;
        }
        router.push('/dashboard/outlet');
        return;
      }

      // 2. LOGIN TERPROTEKSI (LEADER, PRODUKSI, ADMIN, HR, OWNER) - WAJIB PIN / PASSWORD
      if (!pinCode.trim()) {
        throw new Error('Silakan masukkan Password / PIN.');
      }

      // Fase 0B: PIN dicek di server, lalu sesi Supabase Auth disimpan di perangkat.
      const { user } = await signInViaServer({
        username: username.trim().toLowerCase(),
        pin: pinCode.trim(),
      });

      const targetLocId = user.location_id || selectedLocationId || null;
      const activeLoc = locations.find((l) => l.id === targetLocId);

      const sessionData = {
        id: user.id,
        username: user.username,
        active_staff_name: (user.full_name || user.username).toUpperCase(),
        user_id: user.id,
        role: user.role || activeTab.toUpperCase(),
        location_id: targetLocId,
        location_name: activeLoc ? activeLoc.name : 'Pusat',
        must_change_pin: !!user.must_change_pin
      };

      localStorage.setItem('baksoibu_active_staff', JSON.stringify(sessionData));

      // Login pertama dengan PIN acak / setelah reset → wajib buat PIN sendiri
      if (user.must_change_pin) {
        router.push('/dashboard/ganti-pin');
        return;
      }

      const userRole = (user.role || activeTab).toUpperCase();
      if (userRole === 'OWNER' || userRole === 'HR') {
        router.push('/dashboard/executive');
      } else if (userRole.startsWith('ADMIN')) {
        router.push('/dashboard/admin');
      } else if (userRole === 'PRODUKSI' || userRole.includes('KITCHEN')) {
        router.push('/dashboard/production');
      } else {
        // LEADER masuk ke outlet dashboard
        router.push('/dashboard/outlet');
      }

    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbfbfe] flex flex-col justify-center items-center p-4 font-sans text-slate-700">
      <div className="max-w-[520px] w-full space-y-6">
        
        {/* Header Logo Toko Asli */}
        <div className="text-center space-y-2">
         <div className="flex justify-center mb-2">
  <img 
    src="/logo.png" 
    alt="Logo Bakso Ibu" 
    className="w-20 h-20 object-contain drop-shadow-sm" 
  />
</div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Bakso Ibu ERP
          </h1>
          <p className="text-xs font-medium text-slate-400">
            Portal Akses Berdasarkan Peran & Divisi
          </p>
        </div>

        {/* 6 Tab Peran: Outlet, Leader, Produksi, Admin, HR, Owner */}
        <div className="bg-[#eef1f8] p-1.5 rounded-2xl flex items-center justify-between text-xs font-bold gap-1">
          <button
            type="button"
            onClick={() => handleTabChange('outlet')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'outlet'
                ? 'bg-white text-[#5252ea] shadow-xs border border-slate-200/60 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Store className="w-4 h-4" />
            <span className="text-[10px]">Outlet</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('leader')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'leader'
                ? 'bg-white text-[#5252ea] shadow-xs border border-slate-200/60 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span className="text-[10px]">Leader</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('produksi')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'produksi'
                ? 'bg-white text-[#5252ea] shadow-xs border border-slate-200/60 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span className="text-[10px]">Produksi</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('admin')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'admin'
                ? 'bg-white text-[#5252ea] shadow-xs border border-slate-200/60 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span className="text-[10px]">Admin</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('hr')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'hr'
                ? 'bg-white text-[#5252ea] shadow-xs border border-slate-200/60 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="text-[10px]">HR</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('owner')}
            className={`flex-1 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
              activeTab === 'owner'
                ? 'bg-white text-[#ff8a3d] shadow-xs border border-slate-200/60 font-black'
                : 'text-[#ff8a3d]/80 hover:text-[#ff8a3d]'
            }`}
          >
            <Crown className="w-4 h-4" />
            <span className="text-[10px]">Owner</span>
          </button>
        </div>

        {/* Card Form */}
        <div className="bg-white p-7 rounded-3xl border border-slate-100 shadow-xs space-y-5">
          <div className="flex items-center gap-2 text-sm font-black text-slate-800">
            <ShieldCheck className="w-4 h-4 text-[#5252ea]" />
            <span>
              {activeTab === 'outlet' && 'Masuk Outlet (Kasir & Crew)'}
              {activeTab === 'leader' && 'Masuk Leader Outlet'}
              {activeTab === 'produksi' && 'Masuk Tim Rumah Produksi'}
              {activeTab === 'admin' && 'Masuk Admin Operasional'}
              {activeTab === 'hr' && 'Masuk Manajemen HR'}
              {activeTab === 'owner' && 'Masuk Executive Owner'}
            </span>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-red-600">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 text-xs font-bold">
            {/* TAMPILAN KHUSUS OUTLET (KASIR, KITCHEN, RUNNER) - ID AKUN + PIN PRIBADI */}
            {activeTab === 'outlet' ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                    ID AKUN
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      value={crewUsername}
                      onChange={(e) => setCrewUsername(e.target.value)}
                      placeholder="ID dari HR (misal: putri.btp)"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                    PIN
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      inputMode="numeric"
                      value={crewPin}
                      onChange={(e) => setCrewPin(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]"
                    />
                  </div>
                </div>

              </>
            ) : (
              /* TAMPILAN TAB LEADER, PRODUKSI, ADMIN, HR, OWNER - WAJIB PASSWORD/PIN */
              <>
                {/* Pilihan Outlet khusus Leader */}
                {activeTab === 'leader' && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                      OUTLET TUGAS
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                      <select
                        value={selectedLocationId}
                        onChange={(e) => setSelectedLocationId(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]"
                      >
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                    ID AKUN
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ID Akun"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold block">
                    PASSWORD / PIN
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#f6f8fc] border border-slate-200/60 rounded-xl text-slate-800 font-bold focus:outline-none focus:bg-white focus:border-[#5252ea]"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#5252ea] hover:bg-[#4343d6] disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 transition-all mt-2"
            >
              <span>{loading ? 'Memverifikasi...' : 'Buka Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}