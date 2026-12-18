'use client';

// =====================================================================
// components/shared/AccountMenu.tsx — Tombol "Akun" di semua dashboard
// Isi menu: Ganti PIN (semua), Kelola Akun (Owner & HR), Keluar.
// Dipasang sekali di app/dashboard/layout.tsx.
// =====================================================================

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { UserCircle2, KeyRound, Users, LogOut, X } from 'lucide-react';

const STAFF_KEY = 'baksoibu_active_staff';

export default function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [staff, setStaff] = useState<any>(null);

  useEffect(() => {
    try {
      setStaff(JSON.parse(localStorage.getItem(STAFF_KEY) || 'null'));
    } catch {
      setStaff(null);
    }
    setOpen(false);
  }, [pathname]);

  // Tidak ditampilkan di halaman Ganti PIN & Kelola Akun
  if (!staff || pathname === '/dashboard/ganti-pin' || pathname === '/dashboard/akun') return null;

  const role = String(staff.account_role || staff.role || '').toUpperCase();
  const canManage = role === 'OWNER' || role === 'HR';
  const name = staff.active_staff_name || staff.username || 'Akun';

  const go = (path: string) => {
    setOpen(false);
    router.push(path);
  };

  const logout = async () => {
    setOpen(false);
    localStorage.removeItem(STAFF_KEY);
    await supabase.auth.signOut();
    router.replace('/login');
  };

  const itemClass =
    'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 text-left';

  return (
    <div className="fixed left-4 bottom-4 z-40 print:hidden">
      {open && (
        <div className="mb-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-lg p-2">
          <div className="px-3 py-2 border-b border-slate-100 mb-1">
            <div className="text-xs font-black text-slate-900 truncate">{name}</div>
            <div className="text-[10px] font-bold text-slate-400 uppercase">{staff.role}</div>
          </div>
          <button type="button" onClick={() => go('/dashboard/ganti-pin')} className={itemClass}>
            <KeyRound className="w-4 h-4 text-[#5252ea]" /> Ganti PIN
          </button>
          {canManage && (
            <button type="button" onClick={() => go('/dashboard/akun')} className={itemClass}>
              <Users className="w-4 h-4 text-[#5252ea]" /> Kelola Akun
            </button>
          )}
          <button type="button" onClick={logout} className={`${itemClass} text-red-600 hover:bg-red-50`}>
            <LogOut className="w-4 h-4" /> Keluar
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 pl-2.5 pr-3 py-2 rounded-full bg-white border border-slate-200 shadow-md text-xs font-black text-slate-700 hover:border-[#5252ea]"
      >
        {open ? <X className="w-4 h-4" /> : <UserCircle2 className="w-4 h-4 text-[#5252ea]" />}
        Akun
      </button>
    </div>
  );
}