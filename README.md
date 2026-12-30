# Aroma Coffee

Hệ thống quản lý một cửa hàng. Xem [đặc tả V2](MASTER_PLAN.md), [bảng việc](PROGRESS.md) và [quyết định](DECISIONS.md).

## Đóng góp

Tạo nhánh feature/Pxx-yy. Commit và PR ghi mã task. Bảo vệ main bằng một reviewer khác tác giả, hủy duyệt khi có push mới và yêu cầu check verify. Không force push. Dùng ES modules, camelCase API, snake_case SQL, UTC, BIGINT ID chuỗi và VND nguyên. Không log payload. Migration đã dùng chỉ bổ sung bản mới. Chạy npm ci, npm run lint, npm test, npm run build và pytest trước PR.

## Khởi động bản phát triển

```sh
node scripts/env.js
docker compose up -d --build --wait
```

Chỉ tạo .env lần đầu. Kiểm tra tên project và cổng trước khi chạy theo [runbook](docs/runbooks/development.md). Mở [trang kiểm tra kết nối](http://localhost:8080). Dừng bằng docker compose down. Xem [SRS](docs/srs/README.md), [wireframe](docs/srs/wireframes.html), [ERD](docs/erd/README.md), [OpenAPI](docs/openapi/v1.json), [threat model](docs/testing/threat-model.md). Trang chủ mở cửa hàng. Kiểm tra kết nối tại [/status](http://localhost:8080/status).
Tài khoản dev owner@aroma.test dùng DEV_OWNER_PASSWORD trong .env lúc seed lần đầu. Không dùng mật khẩu này ở production.

## Tài khoản P01

Mở http://localhost:8080/account/login bằng đúng hostname trong APP_BASE_URL để trình duyệt gửi Origin hợp lệ. Mật khẩu từ 12 ký tự, tối đa 72 byte UTF-8. Khi nâng từ P00, thêm DEV_OWNER_PASSWORD ngẫu nhiên vào .env trước lần seed P01 đầu tiên. Không lưu file này vào Git. Owner quản lý vai trò và người dùng. Đăng ký công khai chỉ cấp CUSTOMER.

Cấu hình SMTP_URL và SMTP_FROM rồi tạo lại container backend để dùng đặt lại mật khẩu qua email. Thiếu SMTP, API trả 503. Link có hiệu lực 15 phút và dùng một lần. Trong kiểm thử, thư chỉ được chuyển tới hàm nhận trong bộ nhớ.

Chạy docker compose run --rm migrate node backend/tests/identity.js và docker compose run --rm migrate node backend/tests/auth.js trên DB test sau seed. Kiểm thử tạo tài khoản ngẫu nhiên có đuôi example.test. Không chạy trên DB thật. Xem các đường dẫn API trong docs/openapi/v1.json.
P02 kiểm tra schema bằng docker compose run --rm migrate node backend/tests/catalog-schema.js trên dev. Cột quantity tạm có audit trước chuyển ledger ở P06.

## Quản trị danh mục

Sau đăng nhập mở /admin/products. Seed dev lần đầu tạo 30 món, 6 danh mục. Chạy docker compose run --rm migrate node backend/tests/products.js để kiểm thử HTTP, import và bulk. Chỉ dùng DB dev vì bộ thử ghi dữ liệu. Chạy Playwright với --workers=1 để tránh chia sẻ cùng tài khoản owner khi đổi cột. Xem [báo cáo EDU](docs/testing/P02.md). Ảnh và tệp nằm trên volume storage. Backend, worker và migrate dùng chung image được build từ service migrate.

## P03 · Tìm kiếm

Dùng /menu cho tìm kiếm công khai. Ctrl+K trong tài khoản yêu cầu search.global. Mặc định SEARCH_ES=false, SQL vẫn chạy. Bật profile search và tạo alias theo [runbook](docs/testing/P03.md) rồi đặt SEARCH_ES=true và chạy lại docker compose --profile search up -d --wait. Để trở về MySQL đặt lại cờ false. Chỉ dùng cấu hình ES này trên dev. Kiểm tra outbox_events theo status, attempts, lease_until nếu đồng bộ bị chậm. Sửa nguyên nhân rồi reindex trước khi đưa DLQ vào hàng chờ lại.

## POS và KDS

Sau đăng nhập, truy cập [/pos](http://localhost:8080/pos), [/orders](http://localhost:8080/orders) hoặc [/kds](http://localhost:8080/kds) theo quyền. Kiểm thử P04 dùng MySQL phát triển và tạo đơn thực trong cơ sở dữ liệu này. Chỉ chạy trên bộ dữ liệu thử. Xem [bằng chứng P04](docs/testing/P04.md).

Quy trình thu tiền, hoàn tiền, cấu hình payOS và giới hạn kiểm thử tại [P05](docs/testing/P05.md).

## P06 · Kho và mua hàng

- [Kho và mua hàng](http://localhost:8080/admin/inventory) và [kết quả P06](docs/testing/P06.md).

## P07–P13

[Hướng dẫn cho quản lý, thu ngân, pha chế và khách](docs/operator.md) · [Runbook](docs/runbook.md) · [Ma trận T01–48](docs/testing/P13.md) · [Nghiệm thu pilot](docs/pilot.md)

Dùng node scripts/release-test.js để thử HTTPS trong project Docker riêng. Không trỏ vào dữ liệu thật. Bản hiện tại chưa được duyệt chạy pilot.
