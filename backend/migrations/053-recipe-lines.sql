CREATE TABLE recipe_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  recipe_id BIGINT UNSIGNED NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  amount_base DECIMAL(18,6) NOT NULL CHECK(amount_base>0),
  waste_factor DECIMAL(9,6) NOT NULL DEFAULT 0 CHECK(waste_factor BETWEEN 0 AND 1),
  UNIQUE(recipe_id,stock_item_id),INDEX(stock_item_id,recipe_id),
  FOREIGN KEY(store_id,recipe_id) REFERENCES recipes(store_id,id),
  FOREIGN KEY(store_id,stock_item_id) REFERENCES stock_items(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
