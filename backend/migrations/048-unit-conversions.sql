CREATE TABLE unit_conversions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  ingredient_id BIGINT UNSIGNED,
  from_unit VARCHAR(24) NOT NULL, to_unit ENUM('g','ml','pcs') NOT NULL,
  factor DECIMAL(18,6) NOT NULL CHECK(factor>0),
  dimension ENUM('MASS','VOLUME','COUNT') NOT NULL,
  scope_key BIGINT UNSIGNED GENERATED ALWAYS AS (IFNULL(ingredient_id,0)) STORED,
  UNIQUE(store_id,scope_key,from_unit,to_unit),
  FOREIGN KEY(store_id,ingredient_id) REFERENCES ingredients(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
