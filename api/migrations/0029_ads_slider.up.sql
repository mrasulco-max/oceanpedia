-- Iklan slider (khusus aplikasi/mobile): paling bawah Detail Market & tengah isi Detail Berita.
-- Beberapa kampanye live pada slot yang sama tampil bergantian (geser/otomatis), tanpa indikator.
INSERT INTO ad_slots (code, surface, placement, width, height, pages) VALUES
  ('app_market_slider',  'app', 'slider', 720, 360, '{market}'),
  ('app_article_slider', 'app', 'slider', 720, 360, '{article}')
ON CONFLICT (code) DO NOTHING;
