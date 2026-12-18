// =====================================================================
// lib/posClient.ts — Koneksi Supabase khusus tablet POS
// Sesi tablet disimpan terpisah dari sesi login ERP (storageKey berbeda),
// jadi membuka ERP di tablet yang sama tidak mengeluarkan tablet dari mode outlet.
// =====================================================================

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://uafhfbbphzpzpuqsfuja.supabase.co';
const supabaseAnonKey =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVhZmhmYmJwaHpwenB1cXNmdWphIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5NjY1NDQsImV4cCI6MjEwNzU0MjU0NH0.Hdi8A0Y82iFXWKbEFGH8LYitYc_W0y-GZO01y9zFYX8';

export const posSupabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: 'baksoibu-pos-auth', persistSession: true, autoRefreshToken: true },
});

export const POS_DEVICE_KEY = 'baksoibu_pos_device';

export type PosDevice = {
  id: string;
  code: string;
  name: string;
  location_id: string;
  location_name: string;
};

export function getPosDevice(): PosDevice | null {
  try {
    return JSON.parse(localStorage.getItem(POS_DEVICE_KEY) || 'null');
  } catch {
    return null;
  }
}