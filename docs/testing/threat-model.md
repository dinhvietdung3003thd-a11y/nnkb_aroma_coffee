# P00-08 · Biên tin cậy và tích hợp

Trình duyệt khách, nhân viên và nhà cung cấp là nguồn đầu vào chưa tin cậy. Nginx là cổng duy nhất. Node giữ quyền ghi DB, Python không nhận thông tin kết nối DB. Xem [OWASP REST](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html). Ma trận dưới đây là mục tiêu kiểm thử.

| Tài sản và nguy cơ | Kiểm soát cần triển khai | Kiểm chứng |
|---|---|---|
| Phiên, IDOR và chiếm quyền | Kiểm tra phiên, role và store ở mỗi thao tác, thu hồi socket | T01–03,45 |
| Gọi món từ ảnh QR | Mã thay mỗi lượt, giới hạn tốc độ, nhân viên nhận đơn | T31,46 |
| Tồn và tiền bị ghi hai lần | Khóa theo ID, khóa sự kiện duy nhất, replay response, đối soát | T14,19–27,43,48 |
| Webhook giả hoặc đến muộn | SDK kiểm chữ ký, khớp kênh và reference, lưu trước ACK, không tin redirect | T18–22 |
| Xuất dữ liệu, tệp độc và prompt | Quyền theo người tải, giới hạn giải nén, cấm DTD, không đưa PII vào prompt | T08–09,35–40 |
| Mất backup, gián đoạn provider | Mã hóa bản sao ngoài máy, tách khóa, diễn tập phục hồi. MySQL dự phòng tìm kiếm | T12,41,47 |

## Quyết định thử nghiệm

- [payOS](https://payos.vn/docs/moi-truong-test/) không có sandbox tách biệt. Chưa có quyền merchant trong dự án. P05 dùng [SDK Node](https://github.com/payOSHQ/payos-lib-node) và fixture có chữ ký riêng dev/test. [Webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/) phải kiểm tra orderCode, amount, currency, paymentLinkId và reference, phân biệt webhook mẫu. Chưa xác minh hoàn tiền tự động, hạn mức hoặc giao dịch live. Không tạo giao dịch khi chưa được duyệt.
- [Elastic hybrid](https://www.elastic.co/docs/solutions/search/hybrid-search) thử với 8.17.0 trong mạng dev. Trước P03 kiểm tra lại bản vá, client cùng dòng, license thực tế qua API _license và điều khoản phân phối. Không dựa vào quyền dùng RRF native, có thể hợp nhất thứ hạng ở Node rồi đọc lại MySQL. Đo RAM, lag, Recall và độ trễ theo §8.5.
- Embedding ứng viên [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small), khóa revision và kiểm tra license, chiều vector trước khi lập index. Tesseract vie+eng cần benchmark hóa đơn ẩn danh. Forecast so seasonal naive với RandomForest trên rolling split. LLM chưa có khóa, không bật mặc định. Mỗi tool theo allowlist và ngân sách, không SQL tự sinh hay ghi kho. Chưa benchmark.

Chặn pilot khi chưa xác minh merchant, điều kiện dữ liệu, bản quyền triển khai, phục hồi và UAT.
