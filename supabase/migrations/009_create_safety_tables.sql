-- ============================================================
-- Migration 009: Create countries_emergency & city_safety_tips
-- ============================================================
-- Read-only reference data. No RLS — accessed via service role
-- or public read if preferred.
-- ============================================================

-- ─── countries_emergency ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.countries_emergency (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country_code text NOT NULL,               -- ISO 3166-1 alpha-2 (e.g. 'TR')
  country_name text NOT NULL,               -- e.g. 'Türkiye'
  police       text,                         -- e.g. '155'
  ambulance    text,                         -- e.g. '112'
  fire         text,                         -- e.g. '110'
  general      text,                         -- unified emergency number if any
  embassy_note text,                         -- consular advice
  created_at   timestamptz DEFAULT now(),
  UNIQUE (country_code)
);

-- RLS: public read, no write from client
ALTER TABLE public.countries_emergency ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone can read emergency info" ON public.countries_emergency;
CREATE POLICY "anyone can read emergency info"
  ON public.countries_emergency
  FOR SELECT
  TO authenticated
  USING (true);

-- Index for fast lookup by country code
CREATE INDEX IF NOT EXISTS idx_countries_emergency_code
  ON public.countries_emergency (country_code);


-- ─── city_safety_tips ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.city_safety_tips (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  city         text NOT NULL,
  country_code text NOT NULL,               -- FK-like reference
  category     text NOT NULL DEFAULT 'general',  -- e.g. 'transport', 'scam', 'health', 'general'
  tip_tr       text NOT NULL,               -- Turkish tip text
  tip_en       text,                         -- English (optional)
  severity     text DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'danger')),
  created_at   timestamptz DEFAULT now()
);

-- RLS: public read, no write from client
ALTER TABLE public.city_safety_tips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone can read safety tips" ON public.city_safety_tips;
CREATE POLICY "anyone can read safety tips"
  ON public.city_safety_tips
  FOR SELECT
  TO authenticated
  USING (true);

-- Index for fast lookup by city
CREATE INDEX IF NOT EXISTS idx_city_safety_tips_city
  ON public.city_safety_tips (city);

CREATE INDEX IF NOT EXISTS idx_city_safety_tips_country
  ON public.city_safety_tips (country_code);


-- ============================================================
-- SEED DATA: Turkey emergency numbers + sample safety tips
-- ============================================================

INSERT INTO public.countries_emergency (country_code, country_name, police, ambulance, fire, general, embassy_note)
VALUES
  ('TR', 'Türkiye', '155', '112', '110', '112', 'Acil durumlarda 112 genel acil hattını arayabilirsiniz. Jandarma: 156, Sahil Güvenlik: 158.')
ON CONFLICT (country_code) DO NOTHING;

INSERT INTO public.city_safety_tips (city, country_code, category, tip_tr, tip_en, severity)
VALUES
  ('İstanbul', 'TR', 'transport', 'Taksimetre açtırmadan taksiye binmeyin. Uber veya BiTaksi uygulaması kullanın.', 'Never ride a taxi without the meter running. Use Uber or BiTaksi app.', 'warning'),
  ('İstanbul', 'TR', 'scam', 'Sultanahmet ve Taksim bölgesinde "nereden geliyorsunuz?" diye soran kişilere dikkat edin — restoran komisyoncusu olabilirler.', 'Be careful of people asking "where are you from?" near Sultanahmet/Taksim — they may be restaurant touts.', 'warning'),
  ('İstanbul', 'TR', 'general', 'İstanbulkart alarak toplu taşımada indirimli yolculuk yapabilirsiniz.', 'Get an Istanbulkart for discounted public transport rides.', 'info'),
  ('İstanbul', 'TR', 'health', 'Musluk suyu içilebilir olsa da damacana/şişe su tercih edilir.', 'Tap water is technically safe but bottled water is preferred.', 'info'),
  ('Ankara', 'TR', 'general', 'Ankaray ve Metro hatları şehir merkezinde hızlı ulaşım sağlar. EGO Kart alın.', 'Ankaray and Metro lines provide fast transit downtown. Get an EGO Card.', 'info'),
  ('Ankara', 'TR', 'transport', 'Kışın yoğun kar yağışı olabilir. Kış lastiği kontrolü yapın.', 'Heavy snowfall can occur in winter. Check for winter tires.', 'warning'),
  ('Antalya', 'TR', 'general', 'Yaz aylarında sıcaklık 40°C üzerine çıkabilir. Bol su için ve güneş kremi kullanın.', 'Summer temperatures can exceed 40°C. Stay hydrated and use sunscreen.', 'warning'),
  ('Antalya', 'TR', 'transport', 'Antray tramvayı şehir merkezinden Müze-Expo hattına ulaşım sağlar.', 'AntRay tram connects downtown to the Museum-Expo line.', 'info')
ON CONFLICT DO NOTHING;
