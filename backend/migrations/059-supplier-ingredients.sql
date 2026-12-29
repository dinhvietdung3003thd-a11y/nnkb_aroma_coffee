CREATE TABLE supplier_ingredients (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  supplier_id BIGINT UNSIGNED NOT NULL,
  ingredient_id BIGINT UNSIGNED NOT NULL,
  last_price DECIMAL(20,6) CHECK(last_price>=0),supplier_sku VARCHAR(80),UNIQUE(supplier_id,ingredient_id),
  FOREIGN KEY(store_id,supplier_id) REFERENCES suppliers(store_id,id),
  FOREIGN KEY(store_id,ingredient_id) REFERENCES ingredients(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
