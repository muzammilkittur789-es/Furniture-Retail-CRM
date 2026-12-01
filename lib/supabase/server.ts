import { createClient } from "@supabase/supabase-js";

export function normalizeSupabaseUrl(rawUrl?: string): string {
  if (!rawUrl) return "";
  let cleaned = rawUrl.trim();
  // Automatically strip /rest/v1 or trailing slashes if pasted from API Docs
  cleaned = cleaned.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  return cleaned;
}

export function isSupabaseConfigured(): boolean {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

  const hasValidUrl = Boolean(
    url &&
      !url.includes("placeholder") &&
      !url.includes("your-project-id") &&
      url.startsWith("https://")
  );
  const hasValidAnon = Boolean(
    anonKey && !anonKey.includes("placeholder") && !anonKey.includes("your-anon-key")
  );

  // On the server (Node), require a real SUPABASE_SERVICE_ROLE_KEY so placeholder env does not break local mode
  if (typeof window === "undefined") {
    const hasValidService = Boolean(
      serviceKey &&
        !serviceKey.includes("PASTE_YOUR") &&
        !serviceKey.includes("your-service-role-key") &&
        !serviceKey.includes("placeholder")
    );
    return hasValidUrl && hasValidAnon && hasValidService;
  }

  return hasValidUrl && hasValidAnon;
}

export function createServerClient() {
  if (!isSupabaseConfigured()) {
    // Return a lightweight mock client that fails immediately without network timeout
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
            single: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
            gte: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
          }),
          gte: () => ({
            order: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
          }),
          order: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
          single: () => Promise.resolve({ data: null, error: new Error("Supabase unconfigured") }),
        }),
        insert: () => ({
          select: () => ({
            single: () => Promise.resolve({ data: { id: "mock-" + Date.now() }, error: null }),
          }),
          then: (resolve: any) => resolve({ data: null, error: null }),
        }),
        update: () => ({
          eq: () => Promise.resolve({ data: null, error: null }),
        }),
        delete: () => ({
          eq: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    } as any;
  }

  const supabaseUrl = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();

  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: (url, options = {}) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        return fetch(url, {
          ...options,
          cache: "no-store",
          signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));
      },
    },
  });
}
