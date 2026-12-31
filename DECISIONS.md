# Quyết định kiến trúc

## ADR 001 · P00

Một cửa hàng, modular monolith. Node sở hữu transaction, MySQL là nguồn chuẩn. Python chỉ tính toán. Tách profile search và ai để bán hàng không phụ thuộc hai dịch vụ này.

## ADR 002 · Auth

Xem [quyết định về phiên, phân quyền, lỗi và logging](docs/adr/002-auth.md).

## ADR 003 · Development

Dùng project Compose aroma-nnkb-v2 vì tên aroma-coffee đã tồn tại trên máy. Nginx đóng gói luôn frontend tĩnh. Giữ MySQL, Redis, AI và Elasticsearch chỉ trong mạng Compose. Không chạy Compose dev làm production.

## ADR 004 · Thư viện

Khóa uuid 11.1.1 qua overrides để thay bản 8.3.2 bị npm audit cảnh báo trong Sequelize 6. Không hạ Sequelize về 3. Kiểm thử lại đường kết nối, seed và transaction sau khi nâng. Xem lại override khi cập nhật ORM.
P01-01 Compose dev tắt binary log để tạo trigger mà không cấp SUPER cho app. Production cần tài khoản migration riêng có quyền phù hợp và giữ binlog để phục hồi.
P02 dùng Sharp để chuẩn hóa ảnh. Đọc XLSX qua yauzl trong bộ nhớ có giới hạn, ghi bằng write-excel-file. Job export khóa bằng SKIP LOCKED. Ứng dụng và worker dùng chung image và volume. Không sử dụng ExcelJS vì cảnh báo phụ thuộc.
P03 giữ tombstone inactive và dùng external_gte trong Elasticsearch. Snapshot lấy từ MySQL. Không đưa dữ liệu tài khoản lên ES.

## P04 · Tồn trong giai đoạn chuyển tiếp

- Dùng đơn vị bán trong products đến khi P06 có công thức và lô hàng. Giữ số lượng lúc xác nhận, trừ khi bắt đầu pha, trả phần giữ khi hủy trước pha. Chưa dùng cho vận hành thực.
- Chạy một backend Socket.IO. Mọi sự kiện phát từ outbox sau commit, phiên và quyền kiểm tra lại trước khi phát. REST phục hồi khi kết nối lại. Bộ lọc ngày theo UTC+7.

## P05 · Thanh toán

- Tách bill, yêu cầu, tiền thực thu, phân bổ và hóa đơn. Hủy nhóm bill chưa thu cùng lúc để giữ tổng. Làm tròn bằng số nguyên theo thứ tự ID dòng.
- Bắt buộc người duyệt hoàn khác người yêu cầu. Dùng tham chiếu chứng từ khi chi hoàn thủ công. Ca mở có khóa theo nhân viên ngay từ P05.
- SDK payOS tắt mặc định, không retry tạo link sau timeout. Chỉ polling theo mã đã cấp. Chữ ký thử nghiệm và giao dịch QA chỉ trong bộ kiểm thử.

## P06 · Kho và mua hàng

- P06 thay cơ chế tạm P04 bằng sổ kho và lô. Lượng bán mặc định là cache tính lại sau biến động. Định lượng và giá vốn seed chỉ dùng khi phát triển. Hệ số hao hụt là tỷ lệ cộng vào lượng chuẩn. Kích hoạt phiên bản mới không sửa công thức cũ.

## P07 · 30/12/2026

Seed dev dùng ngưỡng 0, 1, 3, 10 triệu đồng và 10.000 đồng mỗi điểm. Có thể đổi tại Hạng thành viên. Giữ lượt 15 phút trước khóa bill. Dùng múi giờ Việt Nam cho giờ vàng và lịch. Ca gắn tài khoản thu ngân đã có hồ sơ nhân viên. Người duyệt phải khác người mở ca.

## P08 · 30/12/2026

QR tĩnh dẫn đến bàn. Mã tại quầy đổi theo mốc 5 phút, quyền khách tối đa 2 giờ. Mỗi lượt xác nhận có phạm vi đơn riêng. Thanh toán trực tuyến tự phục vụ không ghi vào quỹ tiền mặt. Khách không chọn bàn cụ thể được xếp bàn đủ chỗ nhỏ nhất. Đặt chỗ chờ đến giờ sẽ hết hạn, đã xác nhận được chờ thêm tối đa 15 phút hoặc đến hết khung giờ.

## P09

Ghi nhận tiền khi phân bổ, hoàn theo ngày thực tế ở UTC+7. Phân bổ giảm giá lũy kế. Cảnh báo lặp theo ngày tại cửa hàng.

## P10

Giữ BM25 mặc định vì RRF giảm MRR. Gộp đọc trùng chỉ khi đang chạy và có cùng bộ lọc. Chỉ phân loại khái niệm cho phép qua adapter. Cấu hình và giới hạn đo trong docs/testing/P10.md.

## P11

Dùng Tesseract vie mặc định sau so sánh với vie+eng trên 30 mẫu. PO lấy tạm tính trước thuế, giữ thuế và tổng trong chứng từ đối chiếu và audit. Tệp dev giữ 7 ngày, cấu hình từ 1–90 ngày. Luôn xác nhận thủ công.

## P12

So sánh sai số theo thời gian. Giữ ngày chưa quan sát ở trạng thái thiếu. Không tự đặt hàng. FORECAST_WEEKLY chỉ bật sau lần chạy thủ công.

## P13

Giữ image release theo SHA, chỉ triển khai từ main sau CI và duyệt môi trường riêng. Không hạ schema. Bản sao mã hóa độc lập với khóa do vận hành giữ. Drill dùng MySQL cách ly và không thay đổi dấu thời gian backup thật. Quyết định chưa mở pilot cho tới khi đủ bằng chứng nghiệm thu.

## Kiểm toán P13 · 31/12/2026

- Ưu tiên trạng thái phiên và hóa đơn trên sơ đồ. Chỗ đã xác nhận trong khoảng đặt giữ bàn đến khi ghi nhận khách đến hoặc kết thúc giữ. Trạng thái hiển thị không ghi đè lịch sử.
- Chỉ trừ lượng hàng xác nhận còn chờ nếu ETA từ hiện tại đến hết kỳ mua trong phạm vi dự báo theo UTC+7.
- Dùng settings.manage cho trang vận hành. Reindex dùng outbox, kiểm lại quyền lúc chạy, khóa rebuild dùng chung CLI. Kiến trúc hiện dùng alias toàn hệ thống.
- Chỉ chia sẻ promise đang chạy với cùng cửa hàng và truy vấn công khai. Xóa ngay khi thành công hoặc lỗi, không áp dụng với giỏ, token, báo giá hoặc lệnh ghi.
