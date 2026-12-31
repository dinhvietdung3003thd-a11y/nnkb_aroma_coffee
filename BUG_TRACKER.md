# Theo dõi lỗi

P0 chặn phát hành. P1 xử lý trước khi đóng phase. P2 phải có hạn sửa.

| ID | Mức | Trạng thái | Hiện tượng và xử lý |
|---|---|---|---|
| P00-B01 | P1 | Đã khôi phục cấu hình | Compose trùng tên làm tạo lại container mysql của project khác. Đã dùng Compose gốc để tạo lại MySQL 8.0 ở trạng thái created, kiểm tra mount aroma-coffee_mysql_data. Không đọc dữ liệu hoặc xác nhận nội dung. Volume tạm aroma-coffee_db còn giữ. Tách project mới, thêm bước kiểm tra tên. |
| P00-B02 | P1 | Đã sửa | mysql2 trả kết quả GET_LOCK dạng chuỗi, chuyển sang số trước khi so sánh. Fresh và retry đạt. |
| P00-B03 | P1 | Đã sửa | pytest không tìm thấy app từ root, thêm pytest.ini. |
| P00-B04 | P1 | Đã sửa | uuid gián tiếp có cảnh báo moderate. Lockfile sạch và npm audit đạt 0. |
| P00-B05 | P2 | Trước P01 exit | Starlette cảnh báo TestClient dùng httpx. ESLint 9 và dottie có cảnh báo deprecation. Kiểm tra tương thích khi nâng. |
| P01-B01 | P1 | Đã sửa | Trigger không chạy qua prepared statement, thiếu quyền khi có binlog. Dùng query cho DDL tĩnh, tách cấu hình dev. Kiểm tra lại đạt. |
| P01-B02 | P2 | Đã sửa | Playwright điền vào form cũ khi chuyển trang, thêm điều kiện chờ tiêu đề đăng nhập. 12/12 đạt. |
| P02-B01 | P1 | Đã sửa | Esc mất focus sau chọn tệp, tìm kiếm tên gốc sau nhiều lần copy. Bắt Esc đúng trạng thái và ưu tiên khớp tên. E2E đạt. |

## P04 · Đã sửa

- Driver trả chuỗi 0 cho biểu thức kiểm tra tồn. CHECK bảo vệ dữ liệu nhưng phản hồi sai mã lỗi. Đã ép kiểu và xác minh hai lần giữ cùng lượng tồn trả một 409.

## P05 · Đã sửa

- E2E từng chọn đơn đầu danh sách nên dễ nhầm khi có khách khác đặt món. Đã lọc theo mã đơn vừa tạo và chạy lại Chrome đạt.

- Rà soát BR-04 phát hiện chưa chặn lập bill khi cửa hàng tắt trả trước. Đã kiểm tra cấu hình phía máy chủ và ẩn checkout đến khi phục vụ. Fixture kiểm tra 409 trước SERVED.

## P06 · Kho và mua hàng

- Đã sửa tên cột người kiểm kê và phê duyệt, đồng thời bảo đảm xác nhận tranh tồn nhận 409. Đã chạy lại T24–27.

- GitHub CI cuối bộ Playwright cũ không đăng nhập được sau khi thêm ba lượt kiểm thử kho. Đã tách P06 sang nhóm sau khi khởi động lại API trên runner CI để tránh vượt giới hạn đăng nhập. Giữ nguyên giới hạn ứng dụng.

## 30/12/2026 · P06 và P07

Đã sửa lỗi hiện form mở ca khi trạng thái ca còn đang tải. CI 52669625782 đạt. Đã sửa lỗi thiếu useWrite khi mở lịch và ánh xạ productId cho bộ lọc khuyến mãi. Giới hạn còn mở là quy trình thanh toán yêu cầu số tiền dương, chưa phát hành bill miễn phí khi giảm hết giá trị đơn.

## 30/12/2026 · P08

Kịch bản T46 ban đầu thử hủy đơn đã phục vụ nên nhận 409 đúng BR. Đã sửa test để xác minh giao dịch giả lập trong adapter dev, hoàn tất đơn và đóng phiên. Đã xử lý phiên QA còn mở từ lượt lỗi theo cùng quy trình.

## P09

Đã sửa thiếu format khi xuất báo cáo và so sánh xuống dòng trong Chrome. Theo dõi cảnh báo kích thước bundle Vite.

## P10

Đã sửa CI chờ ca POS, API AI thiếu response helper, tokenizer không tương thích và seed nguyên liệu sai ở 7 món. Đã kiểm tra replay seed, tồn kho và chạy lại Chrome. Chưa xác minh tốc độ trên tải câu khác nhau hoặc khóa LLM thật.

## P11

Đã sửa đọc JPEG, đơn vị dính số, ảnh xem trước bị CSP chặn, cạnh tranh khóa PDF và timeout khi quầy mở ca. OCR có thể nhầm l và 1, phải xem lại. Còn cảnh báo Vite chunk lớn và Starlette TestClient.

## P12

Đã sửa định vị biểu đồ nhầm icon trong Playwright, đạt 3/3. Thiếu ETA đơn nhập và lịch sử thực để hiệu chỉnh dự báo.

## P13

- Đã sửa Nginx không ghi được PID khi bỏ quyền root. HTTPS smoke 4/4.
- Đã sửa tải thừa mã quản trị và dịch chuyển menu khi nhận cờ chatbot. Lighthouse trang chủ 98/100.
- Chờ kiểm tra T40 đầy đủ, máy in, staging, cảnh báo ngoài máy và phục hồi từ bản sao ngoài máy. Theo dõi tại docs/pilot.md.

## Kiểm toán sau P13 · 31/12/2026

- Đã sửa lỗi mất công thức khi sao chép, tính PO ngoài kỳ, báo giá thiếu tổng nhu cầu và bàn có đặt chỗ vẫn mở được. Xem audit-copy.js, audit-inbound.js và audit-floor.js.
- Đã sửa bộ chọn báo cáo khi bật AI, trạng thái nút nhập và đổi chính sách thu tiền có thể còn biểu tượng tải. Xem e2e/reports.pw.js, transfer.pw.js và operations.pw.js.
- M06 còn thiếu tách bàn riêng. M09 cần cấu hình trạm thay cho mã DM06. M16 cần xử lý hóa đơn tổng 0 đồng nhất quán từ khuyến mãi tới báo cáo và sổ cái.
- Môi trường dev báo staleBackup và 6 khoản unmatched trong drill. Cần kiểm chứng trước khi quyết định đối soát, chưa tự ghi nhận thanh toán.
