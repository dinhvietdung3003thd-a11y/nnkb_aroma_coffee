CREATE TABLE inventory_reservations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  order_item_id BIGINT UNSIGNED NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  qty DECIMAL(18,6) NOT NULL CHECK(qty>0),
  status ENUM('RESERVED','CONSUMED','RELEASED','WASTED') NOT NULL,
  event_key VARCHAR(150) NOT NULL,
  UNIQUE(store_id,event_key),INDEX(order_item_id,status),
  FOREIGN KEY(store_id,order_item_id) REFERENCES order_items(store_id,id),
  FOREIGN KEY(store_id,stock_item_id) REFERENCES stock_items(store_id,id),
  FOREIGN KEY(store_id,lot_id) REFERENCES stock_lots(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
