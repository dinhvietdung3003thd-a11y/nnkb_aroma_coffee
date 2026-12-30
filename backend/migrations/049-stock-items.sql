CREATE TABLE stock_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  ingredient_id BIGINT UNSIGNED,
  product_variant_id BIGINT UNSIGNED,
  base_unit ENUM('g','ml','pcs') NOT NULL,
  costing_method VARCHAR(24) NOT NULL DEFAULT 'WEIGHTED_AVERAGE',
  CHECK((ingredient_id IS NULL)<>(product_variant_id IS NULL)),
  UNIQUE(ingredient_id),UNIQUE(product_variant_id),
  FOREIGN KEY(store_id,ingredient_id) REFERENCES ingredients(store_id,id),
  FOREIGN KEY(store_id,product_variant_id) REFERENCES product_variants(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
