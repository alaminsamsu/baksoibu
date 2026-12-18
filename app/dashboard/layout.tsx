// =====================================================================
// app/dashboard/layout.tsx — semua halaman di /dashboard wajib login (Fase 0B)
// + tombol "Akun" (Ganti PIN, Kelola Akun, Keluar) di pojok kiri bawah
// =====================================================================

import AuthGuard from '@/components/shared/AuthGuard';
import AccountMenu from '@/components/shared/AccountMenu';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      {children}
      <AccountMenu />
    </AuthGuard>
  );
}