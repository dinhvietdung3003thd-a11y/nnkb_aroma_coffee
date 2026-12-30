# Quyết định thử nghiệm tại cửa hàng

**Chưa mở pilot.** Người phụ trách cửa hàng duyệt phạm vi ca đầu và ký lại sau khi mọi điều kiện chặn đã đóng. Bản local dùng dữ liệu QA. Không nhập hồ sơ khách thật vào môi trường này.

## P13-07 · Biên bản theo vai trò

| Người thử | Kịch bản | Điều kiện đạt | Kết quả |
|---|---|---|---|
| Quản lý | Phân quyền, đổi giá, duyệt nhập kho, kiểm báo cáo cuối ca | Giá mới hiện đúng, lịch sử không đổi, tiền và tồn khớp | Chờ ký |
| Thu ngân | Mở ca, chọn bàn, gửi đơn, chia hóa đơn, nhận tiền, in và đóng ca | In tiếng Việt đúng khổ, không thu trùng, khớp quỹ | Chờ máy in và người dùng |
| Pha chế | Nhận ticket, chuyển trạng thái, mất mạng rồi kết nối lại | Không mất món, không truy cập thanh toán | Chờ ký |
| Khách | Quét QR, xác nhận bàn, chọn cỡ, đặt món và xem trạng thái | Không thấy bàn khác, PIN cũ bị từ chối | Chờ ký |

Mỗi lần thử ghi mã người tham gia, ngày, phiên bản, thiết bị, cỡ giấy, kết quả, phản hồi và mã lỗi. Kiểm tra điều hướng Tab và Shift+Tab, Enter, Esc, thu phóng 200%, xoay màn hình, in lại hóa đơn và kiểm tra cắt giấy. Kiểm thử Chrome tự động 15/15 ở 360, 768 và 1280 px gồm kiểm tra PDF. Chưa in vật lý.

## P13-08 · Điều kiện bên ngoài

- [ ] Chủ quán đối chiếu thông tin pháp nhân, tài khoản nhận và ủy quyền merchant payOS. Xác nhận webhook HTTPS và đối soát độc lập một giao dịch được duyệt, kể cả hủy, trễ, hoàn và gửi lặp. Chỉ bật PAYMENT_PAYOS sau khi ghi kết quả và quy trình hỗ trợ.
- [ ] Kế toán duyệt cách phát hành chứng từ, lưu và điều chỉnh hóa đơn, đối soát sổ quỹ. PDF thử không chứng minh đáp ứng quy định.
- [ ] Người phụ trách quyền riêng tư duyệt thông báo, mục đích, thời hạn lưu từng loại dữ liệu và bản sao, phân quyền, xóa dữ liệu, phản hồi yêu cầu khách, nhà cung cấp AI và xử lý sự cố.
- [ ] Xác minh gửi SMTP, quét ClamAV và thông báo ngoài máy. Xác nhận khóa, hạn mức và chính sách dữ liệu trước khi bật nhà cung cấp AI.
- [ ] Kỹ thuật xác nhận T40, quét image, kết quả staging, khôi phục ngoài máy, rollback và người trực. Kiểm tra tài khoản nhân viên cùng máy in trong ca có giám sát.

## P13-10 · Khi được duyệt

Một cửa hàng, một ca có quản lý. Ghi đầu ca, cuối ca, thời gian gián đoạn, p95, số lần lỗi, chênh lệch tiền và tồn. Mục tiêu sẵn sàng 99% giờ mở cửa cần theo dõi nhiều ca. Dừng ngay khi lộ dữ liệu, mất đơn, trùng tiền hoặc sai tồn. Làm theo [runbook](runbook.md). Quản lý tiếp nhận phản hồi, tạo mục BUG_TRACKER với mã ca đã ẩn danh, mức độ, người xử lý, cách tái hiện và kết quả kiểm thử lại. Lỗi tài chính hoặc dữ liệu chặn mở lại. Chưa có dữ liệu pilot.
