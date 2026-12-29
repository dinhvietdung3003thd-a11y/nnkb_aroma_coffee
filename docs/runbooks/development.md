# Môi trường local · P00

1. Dùng Node theo .nvmrc và Docker Compose v2 trở lên với Linux containers. Chạy docker compose ls -a và kiểm tra tên aroma-nnkb-v2 cùng cổng localhost 8080 chưa do dự án khác dùng. Nếu trùng, dùng -p với tên riêng cho tất cả lệnh và đổi cổng trước khi chạy.
2. Tại thư mục gốc chạy node scripts/env.js đúng một lần. File .env sinh ngẫu nhiên cho dev, bị loại khỏi Git và build context. Script từ chối ghi đè. Không đổi mật khẩu đơn phương khi đã tạo volume.
3. Chạy docker compose up -d --build --wait. MySQL khởi động trước job migrate, job chạy xong với exit 0 thì backend mới nhận lưu lượng. Redis chạy nội bộ. Nginx phục vụ React và chuyển /api/ tới Express. Kiểm tra http://localhost:8080/api/v1/readyz và http://localhost:8080/. Để bật cả hai profile chạy docker compose --profile ai --profile search up -d --build --wait. Dịch vụ AI mới có health, không có model.
4. Khi có lỗi xem docker compose ps -a rồi docker compose logs --tail 50 migrate backend. Không gửi log chứa bí mật. Nếu lỗi checksum, kiểm tra lịch sử và khôi phục file gốc. Không sửa schema_migrations để bỏ qua lỗi. Nếu mất DB, API readyz trả 503. Sau khi DB hồi phục bấm Kiểm tra lại.
5. Dừng bằng docker compose --profile ai --profile search down. Giữ volume để chạy lại. Không dùng --remove-orphans hoặc -v. Không dùng cấu hình dev này trên máy chủ thật.

## Kiểm tra

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run build
python -m pip install -r ai-service/requirements.txt
python -m pytest ai-service/tests -q
docker compose run --rm migrate
docker compose run --rm migrate node backend/tests/database.js
npx playwright install chromium
npx playwright test
```

Dùng Python 3.11 trong virtualenv. Nếu Chrome đã có trên máy, thay lệnh cài Chromium bằng đặt PW_CHANNEL=chrome. Hai test trình duyệt chạy tại 360, 768 và 1280px. Test lỗi chỉ giả lập phản hồi HTTP 503 trong trình duyệt test.

Các kiểm thử DB tạo truy vấn vi phạm ràng buộc có chủ đích. Chỉ chạy trên DB dev riêng sau seed. Không dùng credentials production.
