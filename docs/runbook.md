# Ca trực Aroma

Vận hành chạy node infra/monitoring/check.js mỗi phút từ thư mục release với COMPOSE_FILE, COMPOSE_PROJECT_NAME, ALERT_URL HTTPS trong trình quản lý bí mật. Bật EXPECT_KDS trong giờ mở cửa. Mã 2 có cảnh báo, 3 lỗi gửi, mọi lỗi cần chuyển qua trực hệ thống. Dùng --drill và bỏ ALERT_URL để thử nội bộ. Cửa sổ 5 phút gồm health check, chi phí chỉ tính khi nhà cung cấp trả số token. KDS là số kết nối có quyền. Không công khai log hoặc gắn Docker socket vào web.

1. Kiểm tra docker compose ps, DB, /api/v1/readyz, worker, ES và AI. Khi lỗi HTTP, hết đĩa, RAM hoặc chờ pool, ngừng phát hành, bảo toàn dữ liệu và so sánh phiên bản trước. Nếu KDS mất kết nối, mở lại và đối chiếu đơn đang pha.
2. Thu ngân dừng tạo QR mới nếu có nghi ngờ. Quản lý so khớp merchant theo mã giao dịch và số tiền. Không tự đổi thành đã trả. Chỉ thu tiền mặt sau khi loại trừ giao dịch treo.
3. Tồn lệch thì ngừng bán món liên quan, kiểm kê, đối chiếu ledger và duyệt điều chỉnh. Không sửa balance trực tiếp.
4. Outbox trễ hoặc DLQ thì kiểm tra Redis và worker, khôi phục kết nối, đối chiếu event_id trước retry. Nếu ES lỗi tắt SEARCH_ES, chạy lại backend/src/workers/reindex.js và kiểm tra alias. Tắt cờ AI liên quan khi lỗi dịch vụ.
5. Mất mạng dùng phiếu giấy đánh số duy nhất. Ghi riêng tình trạng thu, kiểm tra đơn đã nhận trước khi nhập bù, quản lý ký đối chiếu cuối ca.
6. Khi backup cũ hơn 24 giờ, kiểm tra mount, dung lượng, khóa và chạy lại bản sao. Diễn tập khôi phục riêng trước khi chấp nhận.

## Sao lưu

Đặt BACKUP_DIR là mount ngoài máy đã kiểm tra quyền, BACKUP_KEY là khóa ngẫu nhiên 32 byte base64 từ kho bí mật riêng. Chạy từ thư mục release, giữ nguyên cấu hình Compose. Ngừng ghi và dọn tệp trong cửa sổ sao lưu, không đổi schema. Lên lịch 02 giờ mỗi ngày, ví dụ cron trên Linux với môi trường đã cấp quyền.

    0 2 * * * cd /opt/aroma/current && mountpoint -q "$BACKUP_DIR" && node scripts/backup/index.js backup
    * * * * * cd /opt/aroma/current && node infra/monitoring/check.js

Chỉ thư mục UUID hoàn tất được dùng. Kiểm tra exit code và cảnh báo tuổi bản sao. Xác minh hàng tháng và trước migration bằng node scripts/backup/index.js verify "$BACKUP_DIR/<uuid>". Dùng drill để tạo và kiểm tra mà không cập nhật backup.lastSuccess. Cần Docker mysql:8.4 và tmpfs đủ chứa SQL, tar và file đã giải nén, mặc định 1 GiB. Việc xác minh tự hủy container riêng, không chuyển lưu lượng. Khi sự cố thật, dừng ghi, bảo quản bản gốc, cần quản lý phê duyệt chuyển sang cụm phục hồi, đối soát giao dịch phát sinh sau snapshot rồi mới mở bán. Không có PITR trong cấu hình này.

## Phát hành

Thử cục bộ bằng node scripts/release-test.js với OpenSSL, Docker, Node 24. Dựng stack riêng cổng loopback 18443 và chứng thư thử một ngày, tự dọn volume của project thử. Không dùng chứng thư thử bên ngoài.

Máy Linux staging và production phải tách biệt. Khóa runner theo workflow tin cậy, không nhận PR công khai. Bảo vệ main và GitHub Environments, yêu cầu duyệt thủ công. Nhãn aroma-staging hoặc aroma-production. Yêu cầu Git, Bash, Docker Compose hỗ trợ !override, Trivy, Node 24, mount backup và dung lượng để giữ ảnh cũ. Cấu hình /opt/aroma/<target>/runtime.env dạng biến shell riêng, chỉ runner đọc. Dùng tên biến từ .env.example, mật khẩu mới, SMTP thật, APP_BASE_URL HTTPS, TLS_BIND là IP:443, TLS_DIR tuyệt đối chứa fullchain.pem và privkey.pem chỉ tiến trình Nginx được đọc. Không đặt bí mật trong cây release. OWNER_EMAIL và OWNER_PASSWORD từ 20 ký tự đến 72 byte chỉ khi khởi tạo. Không seed menu mẫu. Giữ nguyên khóa webhook để đọc lại bằng chứng. Mặc định chỉ dịch vụ lõi. Nếu dùng profile bổ sung, cần kiểm tra riêng worker, model, ClamAV và quyền ES trước duyệt.

Kiểm tra chi nhánh, tạm ngừng ghi, duyệt workflow Approved release sau CI main xanh, chạy staging trước. Xác nhận backup và verify trước cập nhật. Production cần khởi tạo có giám sát với COMPOSE_PROJECT_NAME=aroma-production, COMPOSE_FILE=compose.yml:compose.release.yml và RELEASE_TAG là SHA đã duyệt, tạo liên kết current sau smoke. Không khởi tạo trên volume có dữ liệu cũ. Sau đó mới dùng workflow cập nhật.

Nếu lỗi, giữ chế độ bảo trì. Xác minh schema tương thích với ảnh cũ, dừng profile tùy chọn, chạy SCHEMA_COMPATIBLE=confirmed bash infra/rollback.sh staging (hoặc production đã duyệt). Lệnh khởi động lại backend, worker chính và web từ previous, kiểm tra HTTPS. Với profile phụ cần khởi động lại worker bằng bản đã xác minh riêng. Nếu không tương thích thì sửa tiến, không hạ migration. Chỉ mở lại sau khi đối soát thanh toán, kho và kiểm thử bán hàng thành công.
