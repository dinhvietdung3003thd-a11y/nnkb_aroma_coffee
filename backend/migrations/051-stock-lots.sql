CREATE TABLE stock_lots (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  lot_code VARCHAR(64) NOT NULL,
  expires_at DATETIME(6), on_hand DECIMAL(18,6) NOT NULL DEFAULT 0,
  reserved DECIMAL(18,6) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(20,6) NOT NULL CHECK(unit_cost>=0),
  CHECK(reserved>=0 AND on_hand>=reserved),
  UNIQUE(stock_item_id,lot_code), INDEX(stock_item_id,expires_at,created_at),
  FOREIGN KEY(store_id,stock_item_id) REFERENCES stock_items(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
