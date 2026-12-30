ALTER TABLE orders ADD FOREIGN KEY(store_id,customer_id) REFERENCES customers(store_id,id), ADD COLUMN loyalty_snapshot JSON
