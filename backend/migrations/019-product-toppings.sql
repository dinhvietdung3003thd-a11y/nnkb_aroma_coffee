CREATE TABLE product_toppings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  product_id BIGINT UNSIGNED NOT NULL,
  topping_id BIGINT UNSIGNED NOT NULL,
  min_qty INT UNSIGNED NOT NULL DEFAULT 0,
  max_qty INT UNSIGNED NOT NULL DEFAULT 1,
  CHECK(max_qty>=min_qty AND max_qty>0),
  UNIQUE(product_id,topping_id),
  FOREIGN KEY(store_id,product_id) REFERENCES products(store_id,id),
  FOREIGN KEY(store_id,topping_id) REFERENCES toppings(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
