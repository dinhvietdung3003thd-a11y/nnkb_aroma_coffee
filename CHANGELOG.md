# Thay đổi chưa phát hành

- P00-01/02 Khởi tạo dự án và bảng theo dõi 124 task.

- P00-03 Định tuyến và phác thảo 5 luồng.
- P00-04 Migration kiểm checksum, store, settings và seed dev.
- P00-05–07 Trang trạng thái, Express, FastAPI, Compose, OpenAPI và log có request ID.
- P00-08–09 Threat model, runbook, CI và kiểm thử đa kích thước.
- P01-01 Thêm tài khoản, phiên và phân quyền, khóa ngoại liên cửa hàng, nhật ký bất biến.
- P01-02–07 Thêm API và UI auth, RBAC, rotation, reset qua SMTP, quản lý phiên, nhật ký và kiểm thử MySQL, Playwright.
- P02-01 Thêm schema danh mục, tệp, sản phẩm, biến thể, topping, tùy chọn, import và idempotency.
- P02-02–12 Quản trị sản phẩm, cột, phím tắt, nhập xuất bốn định dạng, worker và kiểm tra EDU.
- P03 Tìm kiếm tiếng Việt, mapping, alias, outbox, BullMQ, hydrate, fallback, menu và tìm kiếm nội bộ.

## P04 · Bán hàng và pha chế

- Sơ đồ bàn, phiên, giỏ hàng, duyệt giá, thêm và hủy món, lịch sử, tra cứu mã đơn, hai trạm KDS và WebSocket qua Nginx.

## P05 · Bill và thanh toán

- Migrations 034–046, thu tiền theo ca, chia bill, payOS, ghi sổ, đối soát, hoàn tiền, PDF 58 và 80 mm. Chi tiết tại docs/testing/P05.md.

## P06 · Kho và mua hàng

- Kho theo lô, định lượng phiên bản, FEFO, giá vốn, nhà cung cấp và nhận hàng từng phần.

## P07 · 30/12/2026

Thêm thành viên, hạng, ưu đãi tại POS, hồ sơ nhân viên, lịch làm, chấm công, sổ quỹ và duyệt chốt ca. Thêm migration 066–076 và kiểm thử quyền.

## P08 · 30/12/2026

Trang chủ mới, menu, giỏ, xác nhận QR tại bàn, trạng thái đơn, hóa đơn theo phiên, tài khoản thành viên, đặt bàn và liên hệ. Màn hình kỹ thuật chuyển sang /status. Thêm migration 077 và 078.

## P09

Bổ sung dashboard, 13 báo cáo, xuất tệp, duyệt chi, tìm báo cáo và hộp thư theo quyền.

## P10

Thêm tìm theo câu, Hỏi quầy, giới hạn chi phí, vector E5 và benchmark RRF. Sửa công thức mẫu bằng phiên bản mới, giữ lịch sử kho.

## P11

OCR chứng từ tiếng Việt, hàng đợi, đối chiếu và tạo đơn mua nháp. Trợ lý báo cáo chỉ đọc với nguồn, kỳ và liên kết xuất.

## P12

Dự báo 7/14 ngày, lịch sử và đề xuất mua nguyên liệu. Migration 086–089.

## P13

Tách tải cửa hàng, nén JS/CSS, thêm vùng đọc chính và ổn định bố cục. Bổ sung kiểm tra deadlock, outbox, hiệu năng, giám sát, sao lưu và phục hồi cô lập, cấu hình phát hành HTTPS, hướng dẫn vận hành và biên bản chặn pilot.

Bổ sung lệnh đo độ phủ trên DB riêng, kiểm tra 19 API, CRUD với ký tự đặc biệt và dọn chứng thư thử nghiệm sau smoke.

## 31/12/2026 · Kiểm toán sau P13

- Thêm trang Vận hành cửa hàng và 5 API, lập lại chỉ mục qua worker.
- Sửa sao chép công thức, giữ bàn, trạng thái chờ thanh toán, báo giá gộp tồn và kỳ giao hàng. Seed bổ sung nhà cung cấp dev.
- Gộp yêu cầu đọc menu và chi tiết công khai trùng nhau trong lúc chờ. Bổ sung k6, hồi quy MySQL, Chrome chuyển tệp, phím tắt và chuyển phiên bản HTTPS local.
- [Báo cáo kiểm toán](FINAL_AUDIT.md) ghi điều kiện còn thiếu trước bảo vệ và pilot.
