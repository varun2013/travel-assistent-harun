# Environment Variables Setup

Pathory requires several environment variables. This document explains **where** to set them and **how** the system protects against misconfiguration.

---

## Required Variables

| Variable | Scope | Where to set | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | Bolt Secrets / Vercel Env | Supabase project URL (`https://gqarkjkv...supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + Server | Bolt Secrets / Vercel Env | Supabase anonymous (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Bolt Secrets / Vercel Env | Supabase service role key (used by `/api/fx/update`) |
| `OPENWEATHER_API_KEY` | Server only | Bolt Secrets / Vercel Env | OpenWeatherMap API key (free tier OK) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Client | Bolt Secrets / Vercel Env | Google Maps API key (Places Autocomplete) |
| `CRON_SECRET` | Server only | Bolt Secrets / Vercel Env | Random string protecting the FX update endpoint |

---

## Where to Configure

### Bolt.new (Preview / Production)

1. Open the Bolt project in the editor.
2. Click the **lock icon** or go to **Environment Variables / Secrets**.
3. Add each variable from the table above with its real value.
4. **Important:** Do NOT edit the `.env` file in the file tree. Bolt auto-generates and locks it. Any changes you make there will be overwritten.
5. **After adding or changing secrets, you must Restart / Redeploy the preview** for the new values to take effect. Server-only variables (like `OPENWEATHER_API_KEY`) are read at runtime, but Bolt may cache the previous process.

### Vercel

1. Go to **Project Settings > Environment Variables**.
2. Add each variable for the appropriate scope (Production / Preview / Development).
3. After adding or changing variables, **redeploy** the project. `NEXT_PUBLIC_*` variables are baked into the build at build time.

### Local Development

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Fill in the real values in `.env.local`.
3. `.env.local` overrides `.env` in Next.js and is git-ignored.

---

## Why `.env` Cannot Be Trusted

Bolt.new auto-manages the `.env` file and may regenerate it with the **wrong Supabase URL** (e.g., `prpbmlsw...supabase.co` instead of `gqarkjkv...supabase.co`).

To protect against this, `lib/supabaseClient.js` includes a **URL guard**:

- If the loaded URL does **not** contain the expected project ref (`gqarkjkv`), the Supabase client is set to `null`.
- Pages that depend on Supabase will show: **"Yanlis Supabase URL yapilandirmasi"** instead of silently hitting the wrong database.
- The console logs `[supabase] URL: gqarkjkv...supabase.co` on startup so you can verify the active URL.

---

## Verification Checklist

After deploying or changing env vars:

1. **Console log check:** Open browser DevTools Console. You should see:
   ```
   [supabase] URL: gqarkjkv...supabase.co
   ```
   If you see `WRONG URL detected!` — the `.env` was regenerated with bad values. Fix via Bolt Secrets UI and redeploy.

2. **API debug check:** Open in browser:
   ```
   /api/trips?debug=1
   ```
   With a valid auth token, this should return:
   ```json
   { "trips": [...], "debug": { "userId": "...", "count": N, "urlUsed": "gqarkjkv...supabase.co" } }
   ```

3. **Weather check:** Open:
   ```
   /api/weather?lat=41.0082&lon=28.9784
   ```
   Should return current weather for Istanbul. If you get `503 { "error": "Weather not configured" }`, set `OPENWEATHER_API_KEY` in your env.

4. **Trips page:** Navigate to `/trips`. Should show your trips or a friendly empty state — never a raw error.

---

## Migration: Schema Cache Reload

After running SQL migrations that add columns (e.g., `003_add_trips_geo_columns.sql`), always include:

```sql
NOTIFY pgrst, 'reload schema';
```

This tells PostgREST to refresh its schema cache, preventing `PGRST205` errors.
