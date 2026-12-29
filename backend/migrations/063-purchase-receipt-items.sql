CREATE TABLE purchase_receipt_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  version INT UNSIGNED NOT NULL DEFAULT 1,
  receipt_id BIGINT UNSIGNED NOT NULL,
  purchase_order_item_id BIGINT UNSIGNED NOT NULL,
  qty DECIMAL(18,6) NOT NULL CHECK(qty>0),lot_code VARCHAR(64) NOT NULL,expires_at DATETIME(6),
  unit_price DECIMAL(20,6) NOT NULL CHECK(unit_price>=0),UNIQUE(receipt_id,purchase_order_item_id,lot_code),
  FOREIGN KEY(store_id,receipt_id) REFERENCES purchase_receipts(store_id,id),
  FOREIGN KEY(store_id,purchase_order_item_id) REFERENCES purchase_order_items(store_id,id),
  UNIQUE(store_id,id),
  FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
