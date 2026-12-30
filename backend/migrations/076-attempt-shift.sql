ALTER TABLE payment_attempts ADD COLUMN shift_id BIGINT UNSIGNED, ADD FOREIGN KEY(store_id,shift_id) REFERENCES shifts(store_id,id), ADD INDEX(shift_id,status)
