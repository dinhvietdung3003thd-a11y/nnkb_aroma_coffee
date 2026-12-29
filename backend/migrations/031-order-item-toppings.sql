CREATE TABLE order_item_toppings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  order_item_id BIGINT UNSIGNED NOT NULL,
  topping_id BIGINT UNSIGNED NOT NULL,
  qty SMALLINT UNSIGNED NOT NULL CHECK(qty>0),
  unit_price_vnd BIGINT NOT NULL CHECK(unit_price_vnd>=0),
  snapshot_json JSON NOT NULL,
  UNIQUE(order_item_id,topping_id),
  FOREIGN KEY(store_id,order_item_id) REFERENCES order_items(store_id,id),
  FOREIGN KEY(store_id,topping_id) REFERENCES toppings(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
