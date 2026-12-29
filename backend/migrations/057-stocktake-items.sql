CREATE TABLE stocktake_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  stocktake_id BIGINT UNSIGNED NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  expected_qty DECIMAL(18,6) NOT NULL CHECK(expected_qty>=0),
  counted_qty DECIMAL(18,6) NOT NULL CHECK(counted_qty>=0),
  variance DECIMAL(18,6) GENERATED ALWAYS AS (counted_qty-expected_qty) STORED,
  lot_version INT UNSIGNED NOT NULL,UNIQUE(stocktake_id,lot_id),
  FOREIGN KEY(store_id,stocktake_id) REFERENCES stocktakes(store_id,id),
  FOREIGN KEY(store_id,stock_item_id) REFERENCES stock_items(store_id,id),
  FOREIGN KEY(store_id,lot_id) REFERENCES stock_lots(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
