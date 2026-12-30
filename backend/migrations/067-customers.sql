CREATE TABLE customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  user_id BIGINT UNSIGNED,
  tier_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(48) NOT NULL,name VARCHAR(100) NOT NULL,phone_normalized VARCHAR(16),birthday DATE,consent_at DATETIME(6),
  spend_vnd BIGINT NOT NULL DEFAULT 0 CHECK(spend_vnd>=0),points BIGINT NOT NULL DEFAULT 0 CHECK(points>=0),
  UNIQUE(store_id,code), UNIQUE(store_id,phone_normalized), UNIQUE(user_id),
  FOREIGN KEY(store_id,user_id) REFERENCES users(store_id,id),
  FOREIGN KEY(store_id,tier_id) REFERENCES loyalty_tiers(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
