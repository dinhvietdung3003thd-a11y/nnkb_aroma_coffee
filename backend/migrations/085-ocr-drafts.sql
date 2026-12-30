CREATE TABLE ocr_drafts (
id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
store_id BIGINT UNSIGNED NOT NULL,job_id BIGINT UNSIGNED NOT NULL UNIQUE,
extracted_json JSON,reviewed_json JSON,reviewed_by BIGINT UNSIGNED,
status ENUM('REVIEW','CONFIRMED','EXPIRED') NOT NULL DEFAULT 'REVIEW',
purchase_order_id BIGINT UNSIGNED, supplier_id BIGINT UNSIGNED,invoice_ref VARCHAR(128),
version INT UNSIGNED NOT NULL DEFAULT 1,
created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
UNIQUE(store_id,id),UNIQUE(store_id,supplier_id,invoice_ref),
FOREIGN KEY(store_id,job_id) REFERENCES ai_jobs(store_id,id),
FOREIGN KEY(store_id,reviewed_by) REFERENCES users(store_id,id),
FOREIGN KEY(store_id,purchase_order_id) REFERENCES purchase_orders(store_id,id),
FOREIGN KEY(store_id,supplier_id) REFERENCES suppliers(store_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
