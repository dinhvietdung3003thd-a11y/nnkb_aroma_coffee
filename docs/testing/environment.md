# P00-01 · Windows x64 · 29/12/2026

Node 24.13.0, npm 11.6.2, Python 3.11.0, uv 0.13.7, Git 2.51.2, Compose 5.0.1. npm ping thành công khi được phép truy cập mạng. Docker CLI có sẵn, pipe Linux Engine chưa mở khi bắt đầu. Không có mysql trong PATH. Dự án mới, toàn bộ chức năng bên dưới cần xây dựng.

| Module | Phạm vi còn thiếu khi bắt đầu | Phase |
|---|---|---|
| M01 Authentication & RBAC | Tài khoản, phiên, quyền, audit | 1 |
| M02 Dashboard | KPI và cảnh báo | 9 |
| M03 Product Management | Product đủ 11 nhóm yêu cầu | 2 |
| M04 Category Management | Danh mục | 2 |
| M05 Variant & Topping | Size, option, giá phụ | 2,4 |
| M06 Table & Area | Bàn, khu vực, đặt trước | 4,8 |
| M07 POS | Bán tại quầy/tại bàn | 4 |
| M08 Order Management | Vòng đời đơn/từng món | 4 |
| M09 KDS | Pha chế realtime | 4 |
| M10 Payment & Invoice | Cash, QR payOS, webhook, hóa đơn/refund | 5 |
| M11 Ingredient | Nguyên liệu, đơn vị | 6 |
| M12 Recipe | Định lượng theo biến thể/topping | 6 |
| M13 Inventory | Nhập xuất, giữ/trừ kho, kiểm kê | 6 |
| M14 Supplier & Purchase | Nhà cung cấp, nhập hàng | 6 |
| M15 Customer & Loyalty | Khách, điểm, hạng | 7 |
| M16 Promotion | Voucher, combo, giảm giá | 7 |
| M17 Employee & Shift | Nhân sự, ca và chốt ca | 7 |
| M18 Customer Website & QR | Menu, gọi món, booking, contact | 8 |
| M19 Reports & Analytics | Báo cáo, đối soát, export | 9 |
| M20 AI Integration | 5 hướng AI | 10–12 |
| M21 Intelligent Search | Elasticsearch, hybrid, global | 3,10 |
| M22 Notification Center | Realtime, lưu thông báo | 9 |
