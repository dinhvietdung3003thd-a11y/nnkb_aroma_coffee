CREATE TABLE ai_messages (
id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
store_id BIGINT UNSIGNED NOT NULL,
conversation_id BIGINT UNSIGNED NOT NULL,
role ENUM('user','assistant') NOT NULL,
redacted_content VARCHAR(512) NOT NULL,
tool_refs_json JSON NOT NULL,
model_version VARCHAR(128) NOT NULL,
feedback ENUM('helpful','unhelpful'),
created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
INDEX(conversation_id,created_at),
FOREIGN KEY(store_id,conversation_id) REFERENCES ai_conversations(store_id,id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
