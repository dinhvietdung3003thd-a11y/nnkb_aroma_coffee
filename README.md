# Aroma Coffee

Hệ thống quản lý một cửa hàng. Xem [đặc tả V2](MASTER_PLAN.md), [bảng việc](PROGRESS.md) và [quyết định](DECISIONS.md).

## Đóng góp

Tạo nhánh feature/Pxx-yy. Commit và PR ghi mã task. Bảo vệ main bằng một reviewer khác tác giả, hủy duyệt khi có push mới và yêu cầu check verify. Không force push. Dùng ES modules, camelCase API, snake_case SQL, UTC, BIGINT ID chuỗi và VND nguyên. Không log payload. Migration đã dùng chỉ bổ sung bản mới. Chạy npm ci, npm run lint, npm test, npm run build và pytest trước PR.

## Khởi động bản phát triển

```sh
node scripts/env.js
docker compose up -d --build --wait
```

Chỉ tạo .env lần đầu. Kiểm tra tên project và cổng trước khi chạy theo [runbook](docs/runbooks/development.md). Mở [trang kiểm tra kết nối](http://localhost:8080). Dừng bằng docker compose down. Xem [SRS](docs/srs/README.md), [wireframe](docs/srs/wireframes.html), [ERD](docs/erd/README.md), [OpenAPI](docs/openapi/v1.json), [threat model](docs/testing/threat-model.md). Trang trạng thái là phần chạy được ở P00. Các luồng nghiệp vụ trong wireframe chỉ là thiết kế.
Tài khoản dev owner@aroma.test dùng DEV_OWNER_PASSWORD trong .env lúc seed lần đầu. Không dùng mật khẩu này ở production.
