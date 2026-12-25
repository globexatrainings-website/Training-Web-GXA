import { createClient } from "@supabase/supabase-js";

// Checks that the caller's own token belongs to an account in portal_admins.
// Uses the anon key with the caller's token, so no service-role key is needed.
export async function isPortalAdmin(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || !token) return false;

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) return false;

  const { data: adminRecord } = await client
    .from("portal_admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();

  return Boolean(adminRecord);
}
