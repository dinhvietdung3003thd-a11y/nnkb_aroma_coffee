# ADR 002 · Chính sách truy cập V2

Mặc định yêu cầu Bearer trên /api/v1, khai báo riêng từng route công khai. P00 chỉ công khai healthz và readyz. Sinh requestId tại máy chủ và chỉ ghi mẫu route, thời lượng, trạng thái. Không ghi query, cookie, nội dung hoặc thông điệp lỗi nội bộ.

P01 dùng access JWT 15 phút trong bộ nhớ, so token_version và trạng thái phiên với DB. Refresh token ngẫu nhiên 7 ngày, lưu hash và family, khóa khi xoay, phát hiện dùng lại thì thu hồi family. Cookie HttpOnly SameSite Strict, Secure khi HTTPS. Kiểm tra Origin và CSRF cho thao tác dùng cookie. Phân quyền và phạm vi từ DB. Khóa store trước khi kiểm tra owner cuối. Lỗi 401 phiên, 403 quyền, 404 ngoài phạm vi, 409 xung đột, 422 validation. Production từ chối khởi động nếu thiếu bí mật hoặc HTTPS. Đây là quyết định thiết kế, theo dõi triển khai P01 trong PROGRESS.md.
