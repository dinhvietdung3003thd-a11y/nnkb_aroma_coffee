CREATE TABLE ai_conversations (
id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
store_id BIGINT UNSIGNED NOT NULL,
user_id BIGINT UNSIGNED,
guest_scope CHAR(64) CHARACTER SET ascii NOT NULL,
purpose VARCHAR(32) NOT NULL,
expires_at DATETIME NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
UNIQUE(store_id,guest_scope,purpose), INDEX(expires_at), UNIQUE(store_id,id),
FOREIGN KEY(store_id) REFERENCES stores(id),
FOREIGN KEY(store_id,user_id) REFERENCES users(store_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
