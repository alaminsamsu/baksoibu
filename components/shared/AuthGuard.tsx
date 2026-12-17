'use client';

// =====================================================================
// components/shared/AuthGuard.tsx — Penjaga sesi semua halaman /dashboard (Fase 0B)
// Tanpa sesi Supabase Auth yang sah, pengguna dikembalikan ke /login.
// =====================================================================

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';

const STAFF_KEY = 'baksoibu_active_staff';
const CHANGE_PIN_PATH = '/dashboard/ganti-pin';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const kick = () => {
      localStorage.removeItem(STAFF_KEY);
      router.replace('/login');
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const raw = localStorage.getItem(STAFF_KEY);
      if (!data.session || !raw) return kick();

      // Wajib ganti PIN dulu sebelum membuka halaman lain
      let staff: any = null;
      try {
        staff = JSON.parse(raw);
      } catch {
        return kick();
      }
      if (staff?.must_change_pin && pathname !== CHANGE_PIN_PATH) {
        router.replace(CHANGE_PIN_PATH);
        return;
      }
      setReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') kick();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router, pathname]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs font-bold text-slate-400">
        Memeriksa sesi...
      </div>
    );
  }

  return <>{children}</>;
}