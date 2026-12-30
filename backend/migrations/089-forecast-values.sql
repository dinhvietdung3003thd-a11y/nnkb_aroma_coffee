CREATE TABLE forecast_values (
id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,store_id BIGINT UNSIGNED NOT NULL,
run_id BIGINT UNSIGNED NOT NULL,variant_id BIGINT UNSIGNED NOT NULL,target_date DATE NOT NULL,
prediction DECIMAL(18,3) NOT NULL CHECK(prediction>=0),lower_bound DECIMAL(18,3),upper_bound DECIMAL(18,3),
UNIQUE(run_id,variant_id,target_date),FOREIGN KEY(store_id,run_id) REFERENCES forecast_runs(store_id,id),
FOREIGN KEY(store_id,variant_id) REFERENCES product_variants(store_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
