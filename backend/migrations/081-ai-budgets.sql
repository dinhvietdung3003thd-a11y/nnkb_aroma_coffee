CREATE TABLE ai_budgets (
store_id BIGINT UNSIGNED NOT NULL,
business_day DATE NOT NULL,
scope_hash CHAR(64) CHARACTER SET ascii NOT NULL,
reserved_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
PRIMARY KEY(store_id,business_day,scope_hash),
FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
