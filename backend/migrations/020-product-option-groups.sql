CREATE TABLE product_option_groups (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  product_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  required BOOLEAN NOT NULL,
  min_select INT UNSIGNED NOT NULL,
  max_select INT UNSIGNED NOT NULL,
  options_json JSON NOT NULL,
  CHECK(JSON_TYPE(options_json)='ARRAY' AND max_select<=JSON_LENGTH(options_json) AND max_select>=min_select AND max_select>0 AND required=(min_select>0)),
  UNIQUE(product_id,name),
  FOREIGN KEY(store_id,product_id) REFERENCES products(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
