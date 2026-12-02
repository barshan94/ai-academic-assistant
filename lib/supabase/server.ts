import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "./env";
import type { Database } from "@/types/database";
import { supabaseFetch, type SupabaseFetchOptions } from "./fetch";

export async function createSupabaseServerClient(options: SupabaseFetchOptions = {}) {
  const cookieStore = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicSupabaseEnv();
  const fetcher = options.deadlineAt === undefined
    ? supabaseFetch
    : (input: RequestInfo | URL, init?: RequestInit) => supabaseFetch(input, init, options);
  return createServerClient<Database>(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: fetcher },
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
        catch { /* Server Components cannot write cookies; middleware will refresh sessions. */ }
      },
    },
  });
}
