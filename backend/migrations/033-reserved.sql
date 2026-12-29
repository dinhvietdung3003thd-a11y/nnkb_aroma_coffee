ALTER TABLE products ADD COLUMN reserved_quantity INT UNSIGNED NOT NULL DEFAULT 0, ADD CONSTRAINT products_reserve_limit CHECK (reserved_quantity <= quantity)
