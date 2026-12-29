ALTER TABLE stock_lots ADD COLUMN expiry_processed BOOLEAN NOT NULL DEFAULT FALSE, ADD INDEX expiry_check(store_id,expiry_processed,expires_at)
