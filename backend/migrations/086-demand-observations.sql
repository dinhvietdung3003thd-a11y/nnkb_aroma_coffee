CREATE TABLE demand_observations (
store_id BIGINT UNSIGNED NOT NULL,variant_id BIGINT UNSIGNED NOT NULL,
business_date DATE NOT NULL,stockout BOOLEAN NOT NULL,
PRIMARY KEY(store_id,business_date,variant_id),
FOREIGN KEY(store_id,variant_id) REFERENCES product_variants(store_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
