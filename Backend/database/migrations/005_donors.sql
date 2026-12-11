-- MIGRATION 005: Add donors and contributions.
-- schema.sql already includes these changes.

CREATE TABLE IF NOT EXISTS donors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    type ENUM('individual', 'organization')
        NOT NULL DEFAULT 'individual',
    email VARCHAR(255),
    phone VARCHAR(30),
    contact_name VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS donor_contributions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    donor_id INT NOT NULL,
    type ENUM('Grant', 'Gear', 'Campaign', 'Other') NOT NULL,
    estimated_value DECIMAL(12, 2) NOT NULL DEFAULT 0,
    gear_items INT UNSIGNED NOT NULL DEFAULT 0,
    gift_date DATE NOT NULL,
    FOREIGN KEY (donor_id) REFERENCES donors(id)
        ON DELETE RESTRICT
);