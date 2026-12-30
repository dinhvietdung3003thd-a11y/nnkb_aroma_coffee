CREATE TABLE forecast_runs (
id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,store_id BIGINT UNSIGNED NOT NULL,
job_id BIGINT UNSIGNED NOT NULL UNIQUE,as_of_date DATE NOT NULL,horizon TINYINT NOT NULL CHECK(horizon IN (7,14)),
model_version VARCHAR(64) NOT NULL,dataset_ref CHAR(64) CHARACTER SET ascii NOT NULL,
dataset_json JSON NOT NULL,metrics_json JSON,data_quality_json JSON,
schedule_key VARCHAR(64),created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
UNIQUE(store_id,id),UNIQUE(store_id,schedule_key),INDEX(store_id,as_of_date),
FOREIGN KEY(store_id,job_id) REFERENCES ai_jobs(store_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
