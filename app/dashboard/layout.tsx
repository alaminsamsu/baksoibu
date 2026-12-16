// =====================================================================
// app/dashboard/layout.tsx — semua halaman di /dashboard wajib login (Fase 0B)
// =====================================================================

import AuthGuard from '@/components/shared/AuthGuard';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}