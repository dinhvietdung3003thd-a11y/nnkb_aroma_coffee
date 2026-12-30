CREATE TABLE promotion_usages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  promotion_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED,
  status ENUM('RESERVED','USED','RELEASED') NOT NULL,expires_at DATETIME(6),
  discount_vnd BIGINT NOT NULL CHECK(discount_vnd>0),snapshot_json JSON NOT NULL,
  UNIQUE(promotion_id,order_id),INDEX(promotion_id,status),INDEX(order_id,status),
  FOREIGN KEY(store_id,promotion_id) REFERENCES promotions(store_id,id),
  FOREIGN KEY(store_id,order_id) REFERENCES orders(store_id,id),
  FOREIGN KEY(store_id,customer_id) REFERENCES customers(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
