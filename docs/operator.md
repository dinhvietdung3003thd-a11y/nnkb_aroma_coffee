# Vận hành Aroma Coffee

## Chuẩn bị cửa hàng

1. Đăng nhập tại /account/login. Quản lý cấp tài khoản riêng cho thu ngân, phục vụ và pha chế, thử quyền trước khi mở ca. Không dùng chung tài khoản chủ.
2. Mở /admin/products, tạo danh mục và sản phẩm nháp. Điền mã, tên, giá VND, đơn vị, ảnh và mô tả. Kiểm tra cỡ mặc định, tùy chọn, topping và chế độ theo dõi tồn. Dùng Alt+N để thêm, Alt+F để tìm, Alt+S để lưu. Khi báo xung đột, tải lại và so sánh trước khi sửa. Khi nhập tệp, xử lý lỗi ở bước xem trước rồi xác nhận một lần.
3. Tại /admin/inventory tạo nguyên liệu, quy đổi đơn vị và nhà cung cấp. Nhập lô, giá vốn và hạn dùng. Kích hoạt công thức đúng cỡ, kiểm tra lượng khả dụng trước khi cho bán. Kiểm kê lệch cần lý do và phê duyệt. Nhận một phần theo lượng thực giao và đối chiếu số còn thiếu.
4. Kiểm tra bàn và mã QR, hạng thành viên, lịch làm, giới hạn ưu đãi, thông báo tồn và kết nối /status. Thu ngân mở ca với tiền thực đếm.

## Bán hàng và đối soát

- Thu ngân mở /pos, chọn bàn trống hoặc mang đi. Ghi cỡ, số lượng, topping và lưu ý. Báo lại khi giá đổi. Tạo đơn, xác nhận và gửi pha chế. Nếu mất phản hồi hãy tra /orders trước khi gửi lại.
- Pha chế mở /kds, nhận đúng phiếu, bấm Bắt đầu rồi Đã xong. Phục vụ đối chiếu mã bàn và ghi nhận đã giao. Hủy sau khi pha cần ghi nhận hao hụt.
- Khách quét QR của bàn đang mở, nhập mã do nhân viên cấp, chọn món tại /menu, kiểm tra giỏ rồi gửi. Nhân viên xác nhận đơn trước khi thu. Theo dõi trên cùng thiết bị tại /track. Khách thành viên xem lịch sử tại /member. Đặt chỗ tại /booking, liên hệ tại /contact.
- Chia hóa đơn trước khi khóa. Đếm tiền và kiểm tra tiền trả lại. Với QR, chỉ giao dịch đã xác minh mới là căn cứ thu. Khi treo, mở danh sách đối soát, không thu lại. Hoàn tiền phải có người duyệt và bằng chứng. Kiểm tra PDF trước khi in. Đóng bàn khi đơn và tiền đã xử lý xong.
- Cuối ca kiểm đếm, nhập số thực, kiểm tra thu chi, hoàn và lý do chênh. Quản lý đối chiếu báo cáo theo ngày địa phương với sổ thu và lịch sử kho. Chỉ đóng ca sau khi xác nhận.

## Kịch bản demo trên dữ liệu phát triển

Mở ba phiên trình duyệt riêng cho thu ngân, pha chế và khách. Dùng một bàn trống và một món có tồn. Quét QR, đặt một phần, đồng bộ KDS, phục vụ và thu tiền thử. Đối chiếu hóa đơn, điểm nếu có, báo cáo và lượng trừ theo công thức. Dùng lại mã bàn sau khi đóng để xác nhận bị từ chối.

Khi các cờ AI tương ứng đã bật, thử /ask với yêu cầu đồ uống theo ngân sách, tìm bằng câu tự nhiên ở /menu, kiểm tra giá và tồn gốc. Tải hóa đơn mẫu tại /account/ocr, sửa đơn vị và kiểm tra tổng trước khi tạo nháp. Chỉ xác nhận nhận hàng mới thay đổi tồn. Hỏi doanh thu ở /account/business rồi mở báo cáo cùng kỳ. Chạy 7 ngày tại /account/forecast, xem ngày thiếu và thay dự phòng. Đối chiếu lô, tồn giữ và ngày giao dự kiến trước khi lập đơn mua riêng.

## Tài liệu kỹ thuật

[OpenAPI](openapi/v1.json) bao phủ đường dẫn và phương thức của 229 thao tác. Một số body khai báo kiểu object chung. Xem validator trong backend/src/modules và ca kiểm thử tương ứng để biết ràng buộc chi tiết. Chạy node scripts/api-docs.js --check để phát hiện thay đổi tuyến. [Quan hệ MySQL](erd/schema.md) lấy từ information_schema sau migration 089, cột khóa theo thứ tự. Đối chiếu UNIQUE và CHECK trong migration khi xác định số lượng bản ghi hợp lệ. Xem [quy trình sự cố](runbook.md) và [điều kiện pilot](pilot.md).

## Vận hành cửa hàng

Chủ quán mở /account/operations để kiểm tra MySQL, alias Elasticsearch, dịch vụ AI nội bộ, mốc sao lưu và 30 tác vụ gần nhất. Đổi thời điểm thu tiền cần xác nhận. Nếu có xung đột phiên bản, đọc lại chính sách mới trước khi thử tiếp. Khi mất chỉ mục, kiểm tra search-worker và Redis, chọn Lập lại chỉ mục một lần rồi chờ trạng thái Hoàn tất. Không có chỉ mục khác với mất kết nối ES. Thời điểm sao lưu không thay cho bằng chứng thử khôi phục.
