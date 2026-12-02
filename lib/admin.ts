import "server-only";
import { getProfile, getUser } from "./supabase-server";

/** Returns the admin user, or null. Admin is decided by the DB flag, which users cannot edit. */
export async function requireAdmin() {
  const user = await getUser();
  if (!user) return null;
  const p = await getProfile(user.id);
  return p?.is_admin ? user : null;
}
