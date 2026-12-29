CREATE TABLE order_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  order_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED,
  from_state VARCHAR(40),
  to_state VARCHAR(40) NOT NULL,
  actor_id BIGINT UNSIGNED,
  reason VARCHAR(500),
  INDEX(order_id,created_at),
  FOREIGN KEY(store_id,order_id) REFERENCES orders(store_id,id),
  FOREIGN KEY(store_id,order_item_id) REFERENCES order_items(store_id,id),
  FOREIGN KEY(store_id,actor_id) REFERENCES users(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
