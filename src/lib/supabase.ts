import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chiave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Client Supabase, oppure null se l'archivio online non è configurato (l'app resta in modalità locale). */
export const supabase: SupabaseClient | null = url && chiave ? createClient(url, chiave) : null;
export const onlineAttivo = supabase !== null;
