CREATE TABLE bill_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  bill_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  allocated_qty SMALLINT UNSIGNED,
  allocated_amount_vnd BIGINT NOT NULL CHECK(allocated_amount_vnd>=0),
  UNIQUE(bill_id,order_item_id),
  FOREIGN KEY(store_id,bill_id) REFERENCES bills(store_id,id),
  FOREIGN KEY(store_id,order_item_id) REFERENCES order_items(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
