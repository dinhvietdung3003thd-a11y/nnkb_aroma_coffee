CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actor_id BIGINT UNSIGNED,
  action VARCHAR(96) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT UNSIGNED,
  before_json JSON,
  after_json JSON,
  request_id CHAR(36) NOT NULL,
  ip_masked VARCHAR(48),
  INDEX(store_id,created_at), INDEX(store_id,entity_type,entity_id),
  FOREIGN KEY(store_id,actor_id) REFERENCES users(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
