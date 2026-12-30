ALTER TABLE shifts ADD COLUMN reviewed_by BIGINT UNSIGNED, ADD COLUMN review_note VARCHAR(500), ADD COLUMN close_note VARCHAR(500), ADD FOREIGN KEY(store_id,reviewed_by) REFERENCES users(store_id,id)
