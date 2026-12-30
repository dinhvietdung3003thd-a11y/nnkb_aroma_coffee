CREATE TABLE purchase_receipts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  purchase_order_id BIGINT UNSIGNED NOT NULL,
  received_by_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(48) NOT NULL,status ENUM('DRAFT','CONFIRMED') NOT NULL DEFAULT 'DRAFT',
  invoice_file_id BIGINT UNSIGNED,confirmed_at DATETIME(6),UNIQUE(store_id,code),
  FOREIGN KEY(store_id,purchase_order_id) REFERENCES purchase_orders(store_id,id),
  FOREIGN KEY(store_id,received_by_id) REFERENCES users(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
