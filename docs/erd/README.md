# Schema v2 · P00

```mermaid
erDiagram
 STORES ||--o{ SYSTEM_SETTINGS : configures
```

stores.id là BIGINT unsigned trả về chuỗi. code duy nhất, name bắt buộc. timezone mặc định Asia/Ho_Chi_Minh, currency giới hạn VND, status ACTIVE hoặc INACTIVE. system_settings.store_id tham chiếu stores.id, cấm xóa khi còn tham chiếu. key duy nhất trong quán. value_json lưu cấu hình hoặc tham chiếu bí mật. checkout.prepay mặc định false. Cả hai có version dùng khi cập nhật, created_at và updated_at UTC chính xác microsecond.

schema_migrations ghi tên, SHA-256 và thời điểm áp dụng. Một câu DDL mỗi file. Khi dừng giữa DDL và ghi checksum, so sánh SHOW CREATE TABLE với bản phát hành trước khi xác nhận lại lịch sử migration. Không chạy lại DDL mù. ERD dự kiến các phase sau ở MASTER_PLAN §10.
P01 users và roles nối qua user_roles với FK theo store. roles liên kết permissions qua role_permissions. refresh_tokens, password_reset_tokens, user_preferences thuộc user. audit_logs chỉ cho phép thêm.
P02 categories → products → product_variants và product_option_groups. product_toppings nối toppings. files lưu khóa ảnh dùng chung, import_jobs liên kết tệp và người thực hiện. idempotency_keys giới hạn theo store, actor, operation. Quantity tạm trước P06.

[Quan hệ thực tế sau migration 089](schema.md) được xuất bởi backend/tests/erd.js trên MySQL 8.4.
