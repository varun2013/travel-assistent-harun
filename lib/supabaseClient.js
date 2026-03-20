import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasSupabaseEnv = !!supabaseUrl && !!supabaseAnonKey;

// Bolt bazen yanlış project ref'li .env regen edebiliyor.
// Doğru ref: gqarkjkvwbxrpjxxghia
// Yanlış ref örneği: prpbmlswujewasvhfqha
const EXPECTED_REF = "gqarkjkv";
const BLOCKED_REF = "prpbmlsw";

// Local dev’de engelleme yapmayalım (kolay test için).
// Preview/Prod’da yanlış URL gelirse Supabase client’ı disable edelim.
const isWrongUrl =
  hasSupabaseEnv &&
  process.env.NODE_ENV !== "development" &&
  supabaseUrl &&
  (!supabaseUrl.includes(EXPECTED_REF) || supabaseUrl.includes(BLOCKED_REF));

/** UI tarafında "Yanlış Supabase URL yapılandırması" göstermek için */
export const isWrongConfig = isWrongUrl;

if (!hasSupabaseEnv) {
  console.warn(
    "[supabase] env missing: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY"
  );
} else if (isWrongUrl) {
  console.error(
    `[supabase] WRONG URL detected! Expected ref to contain "${EXPECTED_REF}" (and not contain "${BLOCKED_REF}") but got: ${supabaseUrl}. Client disabled.`
  );
} else if (typeof window !== "undefined") {
  // Client console’da bir kez anlaşılır log
  console.info(
    "[supabase] URL:",
    supabaseUrl.replace(
      /https:\/\/([a-z0-9]+)\.supabase\.co.*/,
      "$1…supabase.co"
    )
  );
}

export const supabase =
  hasSupabaseEnv && !isWrongUrl
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;
