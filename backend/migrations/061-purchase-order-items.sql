CREATE TABLE purchase_order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  purchase_order_id BIGINT UNSIGNED NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  ordered_qty DECIMAL(18,6) NOT NULL CHECK(ordered_qty>0),
  received_qty DECIMAL(18,6) NOT NULL DEFAULT 0,unit_price DECIMAL(20,6) NOT NULL CHECK(unit_price>=0),
  CHECK(received_qty>=0 AND received_qty<=ordered_qty),UNIQUE(purchase_order_id,stock_item_id),
  FOREIGN KEY(store_id,purchase_order_id) REFERENCES purchase_orders(store_id,id),
  FOREIGN KEY(store_id,stock_item_id) REFERENCES stock_items(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
