-- =========================================================================
-- DEV SEED: Insert sample itinerary_items for testing
-- =========================================================================
-- USAGE:
--   1. Find your trip_id and user_id from the trips table
--   2. Replace <TRIP_ID> and <USER_ID> below
--   3. Adjust day_date values to match your trip's date range
--   4. Run in Supabase SQL Editor (Dashboard → SQL Editor)
--
-- WARNING: Dev-only. Do NOT run in production.
-- =========================================================================

-- Replace these with real values from your DB:
-- SELECT id, user_id, destination, start_date, end_date FROM trips LIMIT 5;

DO $$
DECLARE
  v_trip_id  uuid := '<TRIP_ID>';    -- e.g. 'a1b2c3d4-...'
  v_user_id  uuid := '<USER_ID>';    -- e.g. 'e5f6g7h8-...'
  v_day1     date := '2025-04-01';   -- match your trip start_date
  v_day2     date := '2025-04-02';
  v_day3     date := '2025-04-03';
BEGIN

-- Day 1
INSERT INTO itinerary_items (trip_id, user_id, day_date, start_time, end_time, item_type, title, location_name, source, notes)
VALUES
  (v_trip_id, v_user_id, v_day1, '09:00', '10:30', 'place',   'Ayasofya Ziyareti',        'Ayasofya Camii',        'manual', 'Erken git, kalabalık olmadan gez.'),
  (v_trip_id, v_user_id, v_day1, '11:00', '12:00', 'place',   'Topkapı Sarayı',           'Topkapı Sarayı',        'manual', NULL),
  (v_trip_id, v_user_id, v_day1, '12:30', '13:30', 'meal',    'Sultanahmet''te Öğle Yemeği', 'Matbah Restaurant',   'manual', 'Osmanlı mutfağı denemeli.'),
  (v_trip_id, v_user_id, v_day1, '14:00', '16:00', 'place',   'Kapalıçarşı Gezisi',       'Kapalıçarşı',           'manual', 'Hediyelik eşya alışverişi.'),
  (v_trip_id, v_user_id, v_day1, '19:00', '21:00', 'meal',    'Boğaz Manzaralı Akşam Yemeği', 'Banyan Restaurant', 'manual', NULL);

-- Day 2
INSERT INTO itinerary_items (trip_id, user_id, day_date, start_time, end_time, item_type, title, location_name, source, notes)
VALUES
  (v_trip_id, v_user_id, v_day2, '10:00', '12:00', 'place',   'Dolmabahçe Sarayı',        'Dolmabahçe Sarayı',     'manual', 'Online bilet al.'),
  (v_trip_id, v_user_id, v_day2, '13:00', '14:00', 'meal',    'Beşiktaş''ta Balık Ekmek',  'Beşiktaş İskelesi',    'manual', NULL),
  (v_trip_id, v_user_id, v_day2, '14:30', NULL,     'transit', 'Kadıköy Vapuru',           'Beşiktaş - Kadıköy',    'manual', 'Vapur keyfi!'),
  (v_trip_id, v_user_id, v_day2, '15:30', '17:00', 'place',   'Kadıköy Çarşısı & Moda',   'Kadıköy',               'manual', 'Sokak lezzetlerini dene.'),
  (v_trip_id, v_user_id, v_day2, '20:00', '22:00', 'event',   'Canlı Müzik',              'Kadıköy Sahne',          'manual', NULL);

-- Day 3
INSERT INTO itinerary_items (trip_id, user_id, day_date, start_time, end_time, item_type, title, location_name, source, notes)
VALUES
  (v_trip_id, v_user_id, v_day3, '09:00', '11:00', 'place',   'Basilika Sarnıcı',         'Yerebatan Sarnıcı',     'manual', NULL),
  (v_trip_id, v_user_id, v_day3, '11:30', '13:00', 'place',   'Arkeoloji Müzesi',         'İstanbul Arkeoloji Müzesi', 'manual', NULL),
  (v_trip_id, v_user_id, v_day3, NULL,     NULL,    'meal',    'Eminönü''nde Balık Ekmek',  'Eminönü İskelesi',     'manual', 'Klasik İstanbul deneyimi.');

END $$;

-- Verify:
-- SELECT day_date, start_time, item_type, title FROM itinerary_items WHERE trip_id = '<TRIP_ID>' ORDER BY day_date, start_time NULLS LAST;
