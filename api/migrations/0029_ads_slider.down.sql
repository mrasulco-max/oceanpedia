DELETE FROM ad_slots WHERE code IN ('app_market_slider', 'app_article_slider') AND NOT EXISTS (SELECT 1 FROM ad_campaigns WHERE slot_code IN ('app_market_slider', 'app_article_slider'));
