-- MIGRATION 004: store configurable rental settings (e.g. Base Camp pickup/return hours).
--
-- Run once, after 003. schema.sql already includes these changes.

-- 1. Create rental_settings table
CREATE TABLE IF NOT EXISTS rental_settings (
    setting_key VARCHAR(64) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_by VARCHAR(50) NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 2. Seed default Base Camp pickup/return hours (Mon-Thu, 6:00 PM - 9:00 PM)
INSERT IGNORE INTO rental_settings
    (setting_key, setting_value)
VALUES
    ('base_camp_hours', '{"daysOfWeek":[1,2,3,4],"openTime":"18:00","closeTime":"21:00"}');
