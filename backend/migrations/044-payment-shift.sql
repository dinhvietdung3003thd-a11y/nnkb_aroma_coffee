ALTER TABLE payment_transactions ADD FOREIGN KEY(store_id,shift_id) REFERENCES shifts(store_id,id)
