# SRS 2.0 · Một cửa hàng

Yêu cầu chuẩn theo [MASTER_PLAN](../../MASTER_PLAN.md) §2, 4–7. Theo dõi kiểm thử T01–48 tại §13. Các route dưới đây là hợp đồng thiết kế, kiểm tra tiến độ trước khi dùng.

| Đối tượng | Điều hướng dự kiến | Quyền và kết quả |
|---|---|---|
| Khách | / → /menu → /menu/:slug → /cart, /booking, /contact, /loyalty, dialog chatbot | Chỉ món active, booking chống trùng, loyalty của mình |
| Khách tại bàn | /t/:tableCode → xác minh → /cart → /order/:publicToken → /checkout/:publicToken | Nhân viên nhận đơn, hết phiên thu hồi quyền, chờ xác minh tiền |
| Tài khoản | /account/{login,register,forgot,reset,profile,sessions} | Chỉ hồ sơ và phiên của mình |
| Quầy | /pos → /orders/:id → /checkout/:id → /invoices/:id, /kds | Ca hợp lệ, KDS cập nhật từng món, quyền thanh toán riêng |
| Quản trị | /admin → /admin/{products,categories,variants,toppings,areas,tables,bookings,orders,payments,refunds,expenses} | Sidebar theo quyền, sản phẩm có new, :id, :id/edit, import, trash |
| Kho | /admin/inventory/{ingredients,recipes,ledger,receive,issue,stocktakes,lots,suppliers,purchases,receipts} | Chứng từ xác nhận ghi ledger |
| Nội bộ | /admin/{customers,loyalty,promotions,employees,roles,shifts,audit,settings,notifications,health} | Kiểm quyền từng đối tượng |
| Phân tích | /admin/reports/{revenue,inventory,operations}, /admin/ai/{ocr,business,forecast} | OCR chỉ tạo nháp, báo cáo có nguồn, Ctrl+K toàn cục có phân quyền |

Xem wireframes.html. Desktop 1280, tablet 768 và mobile 360. Điều hướng bằng tab, focus rõ, nút tối thiểu 44px. Mạng lỗi giữ giỏ và cho thử lại có idempotency. Không hiển thị thành công khi chưa có xác nhận. Chủ dự án đã duyệt luồng P00-03 để triển khai.
