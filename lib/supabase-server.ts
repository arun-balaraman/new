import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "./env";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Supabase client acting as the signed-in user (RLS applies). */
export async function userClient() {
  const store = await cookies();
  return createServerClient(url(), anon(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* server component */ }
      },
    },
  });
}

/** Service-role client: bypasses RLS. Server only, never expose. */
export function adminClient() {
  return createClient(url(), serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Verified current user (validated with Supabase Auth, not just read from the cookie). */
export async function getUser() {
  const sb = await userClient();
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

export async function getProfile(userId: string) {
  const { data } = await adminClient().from("profiles").select("*").eq("id", userId).single();
  return data as null | {
    id: string; email: string | null; is_admin: boolean; stripe_customer_id: string | null;
    subscription_status: string | null; current_period_end: string | null;
  };
}

export function isSubscribed(p: { subscription_status: string | null; current_period_end: string | null } | null) {
  if (!p) return false;
  const active = p.subscription_status === "active" || p.subscription_status === "trialing";
  return active && (!p.current_period_end || new Date(p.current_period_end) > new Date());
}
