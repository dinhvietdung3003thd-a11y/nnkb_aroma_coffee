# Aroma Coffee · Kiểm toán cuối dự án

Ngày 31/12/2026 · [MASTER_PLAN V2.0](MASTER_PLAN.md) · Mốc đối chiếu 07351b2 và thay đổi trên feature/P13-audit.

**Có thể bảo vệ bằng demo local có kiểm soát. Chưa đủ bằng chứng để chạy pilot hoặc thu tiền thật.** Nên trình diễn một đơn tiền mặt xuyên suốt từ chọn món tới KDS, in PDF, biến động kho và doanh thu. Phần QR dùng hợp đồng SDK offline, chỉ rõ dữ liệu thử cho hội đồng. Tránh trình bày kết quả trên bộ seed như chỉ số của một quán đang kinh doanh.

## Phạm vi và cách chấm

Đọc kế hoạch, ghép từng ID trong §14 với tệp triển khai hoặc kiểm thử, kiểm tra đường dẫn, đối chiếu 22 module, 16 tiêu chí môn học, schema và các luồng quan trọng. Không dùng nhãn DONE trong PROGRESS làm bằng chứng. Đây là kiểm toán theo yêu cầu và phép thử chọn lọc. Chưa xác minh từng nhánh thực thi, mọi điều kiện nghiệm thu hoặc vận hành ngoài máy.

| Mức | Số task | Ý nghĩa |
|---|---:|---|
| T | 88 | Có kiểm thử liên quan chạy ở đợt này. Phạm vi đạt giới hạn ở hành vi ghi trong dòng. |
| M | 22 | Có mã, cấu hình hoặc chứng cứ cũ. Chưa kiểm chứng lại toàn bộ tiêu chí. |
| C | 12 | Còn khoảng trống chức năng, phê duyệt hoặc bằng chứng cần bổ sung. |
| B | 2 | Phụ thuộc thiết bị, người nghiệm thu hoặc pilot thực tế. |

Các mức trên đo mức bằng chứng, không quy đổi thành tỷ lệ hoàn thành. Tên ca không có thư mục tra trong [backend/tests](backend/tests) hoặc [e2e](e2e). Xem [ma trận T01–T48 và BR-01–29](docs/testing/P13.md) để tra cứu lịch sử. Khi khác nhau, ưu tiên kết quả và giới hạn của đợt này.

## Kết quả đo lại

- Windows, Docker Desktop, MySQL 8.4, Redis, Elasticsearch, FastAPI, Node 24, React build qua Nginx. Dựng stack kiểm toán riêng, cổng loopback 18081. Các cờ chat, truy vấn ngôn ngữ tự nhiên, OCR, báo cáo AI, dự báo và ES đều bật. Hybrid và thanh toán payOS trực tuyến tắt. Một project MySQL khác dùng seed sạch, không ghi fixture vào DB làm việc.
- Cài schema đến 089. Đối chiếu information_schema có 78 bảng, tìm thấy 73/73 tên bảng §10.1. Cột counted_by, approved_by, received_by thêm hậu tố _id. Payload webhook dùng payload_encrypted. ai_jobs không có output_ref riêng, truy xuất qua job_id. forecast_runs lấy trạng thái qua ai_jobs. ocr_drafts liên hệ tệp qua job, phiếu nhận qua đơn mua. Đây là khác biệt vật lý cần ghi rõ khi thuyết trình. Chưa khẳng định mọi index và CHECK tương đương.
- Lint, build và 16/16 Vitest đạt. 39/39 script Node trên DB mới đạt, gồm auth, sản phẩm, thanh toán, kho, nhân sự, báo cáo, OCR, dự báo và 3 kiểm thử audit. 10/10 script ở stack ES đạt gồm analyzer, search, outbox, retry, resilience, natural, chat, relevance, lag, invariants. Có giao nhau giữa các bộ kiểm thử. Không cộng thành số yêu cầu độc lập.
- Pytest máy chủ 11 đạt, 4 bỏ qua. Docker 14 đạt, 1 bỏ qua, 1 cảnh báo. Đợt đo coverage trước các thay đổi cuối của floor và quote đạt 36/36 script, 89,60% dòng, 90,97% nhánh và 79,87% hàm trong auth, orders, payments, inventory. Không phải coverage toàn dự án.
- Chrome qua Playwright ở 360, 768 và 1280 px. Nhóm tài khoản, CRUD, tìm kiếm và trạng thái 21 lượt, quầy/KDS/kho/khách hàng 12, báo cáo và khách tại bàn 9, chatbot/trợ lý/OCR/dự báo 12, vận hành 3, chuyển tệp 3. Kết quả tổng hợp theo nhóm, có khởi động lại backend giữa các nhóm để không cộng dồn hạn mức đăng nhập. Cả 60 tổ hợp kịch bản và viewport đều có lượt đạt. Sau sửa, vận hành và chuyển tệp đạt 6/6, nhóm bảng sản phẩm và menu đạt 6/6. Không chạy lại cả 60 trên cùng một bản build cuối. Ghi nhận timeout ở nút xác nhận và nhập tệp, cùng bộ chọn JSON trùng nội dung aria-live. Đã thay trạng thái loading bằng nút khóa khi chờ ở các điểm này, dùng bộ chọn theo title và khôi phục chính sách qua API sau kiểm thử.
- API có 229 cặp phương thức và đường dẫn trong [OpenAPI](docs/openapi/v1.json), đối chiếu bằng node scripts/api-docs.js --check. Còn body kiểu object chưa đặc tả hết trường. Năm thao tác vận hành mới gồm GET/PATCH /settings, GET /admin/health, GET /admin/jobs và POST /admin/search/reindex. Chính sách hiện cấu hình prepay. Kiểm tra truy cập ẩn danh 401, xung đột phiên bản 409, gửi lại yêu cầu và worker thật chuyển SENT. Health đọc alias và readiness, chưa xác nhận heartbeat của mọi worker.
- ES trả token ca, phe, sua, da. 94 lượt lexical trên 30 sản phẩm có biến thể lặp, một nhãn đúng mỗi câu, Recall@10, MRR và nDCG đều 1, p95 24 ms. 20 sự kiện từ commit tới SENT có p95 492,783 ms, chưa đo thời điểm hiển thị trên mọi client. Kiểm retry qua queue ngoại tuyến biệt lập. Benchmark cũ trong P03 và P10 không thay thế đo hybrid ở đây.
- payOS dùng SDK với hợp đồng ký offline. Kiểm create/status/cancel, chữ ký sai, gửi cùng webhook đúng 10 lần, thiếu, thừa, muộn và tranh chấp QR với tiền mặt. Số dư, hóa đơn và phân bổ đạt trên DB thử. Chưa có callback HTTPS công khai, xác minh tiền ngân hàng, hoàn tiền ngoài hệ thống hoặc tài khoản merchant.
- Đối chiếu mock, stub, placeholder, TODO và FIXME trong mã ứng dụng và các test liên quan. Gặp placeholder nhập liệu, bcrypt dummy, mẫu OCR, dữ liệu dev và phản hồi chặn ở trình duyệt cho tình huống thử. Không thấy bằng chứng các giao dịch tiền mặt hoặc tồn kho dùng mảng tĩnh thay DB. Kết quả QR qua fixture, SMTP thử, chuỗi dự báo và ảnh hóa đơn tổng hợp không chứng minh dịch vụ ngoài.

### Tải menu công khai

Chạy [scripts/menu.k6.js](scripts/menu.k6.js) với grafana/k6:0.57.0 trong mạng Docker biệt lập, qua Nginx. 50 VU, mỗi VU đọc danh mục, tìm SP001 rồi mở chi tiết. Ngưỡng p95 đặt cho bài local là 500 ms. Mỗi lượt đạt 300/300 kiểm tra trên 150 yêu cầu. Khi vừa build vừa chạy Chrome, p95 817,83 ms vượt ngưỡng. Đo riêng trước sửa đạt 388,73 ms. Sau khi gộp yêu cầu đọc đồng thời cùng cửa hàng, cùng tham số, p95 122,8 ms. Promise được xóa khi trả kết quả hoặc lỗi. Hai Vitest kiểm cách ly và nạp lại. Chỉ đo một đợt mỗi cấu hình, truy vấn trùng nhiều, không suy ra hiệu năng khi mỗi khách chọn một món khác nhau hoặc ghi đơn.

## Năm tính năng AI

| Luồng | Bằng chứng | Giới hạn |
|---|---|---|
| Chat | 41 câu, 84 thẻ, kiểm hết hàng và giá. [Phiếu đánh giá](docs/testing/P10-rubric.md) | Người dùng xác nhận đã thử, không có tỷ lệ chấm chi tiết. |
| Tìm tự nhiên | 45 mẫu phân tích chính xác, kiểm cả SQL và ES | Có luật dự phòng, chưa đo LLM thật hoặc lợi ích RRF trên truy vấn mới. |
| OCR | Xử lý ảnh, PDF, đối chiếu và sửa. 100/100 trường hợp lệch tổng được phát hiện. Xác nhận chỉ tạo PO nháp. | Đây là tỷ lệ phát hiện sai tổng trên fixture, không phải độ chính xác OCR. Thiếu đa dạng hóa đơn thật và daemon quét virus. |
| Hỏi báo cáo | 36 câu và 43 giá trị khớp trên DB thử, mở báo cáo cùng kỳ | Chưa đánh giá diễn đạt tự do với nhà cung cấp thật. |
| Dự báo | Kiểm 55 biến thể, cutoff, thiếu lịch sử, ETA, backtest Python và hiển thị. | [Kết quả cũ](docs/testing/P12.md) dùng chuỗi tuần lặp, cần dữ liệu lịch sử để xác nhận độ chính xác. |

## Sai lệch đã xử lý

| Vấn đề | Sửa và kiểm tra |
|---|---|
| Bản sao món mất công thức | Sao chép dòng của phiên bản đang dùng sang bản nháp độc lập, giữ tồn bằng 0. audit-copy.js so 6 dòng. |
| Hai size cùng dùng một nguyên liệu | Cộng nhu cầu toàn giỏ theo stock item bằng Decimal. audit-floor.js xác nhận mỗi dòng đủ, cả giỏ trả 422. |
| Bàn đã đặt vẫn hiện trống, bill khóa chưa đổi nhãn | Tính trạng thái từ đặt chỗ và bill. Chặn mở hoặc chuyển tới bàn đang giữ, cho phép khi ghi nhận khách đến. Kiểm 409, OCCUPIED và WAITING_PAYMENT. |
| Hàng đến muộn làm giảm lượng mua | Lọc ETA theo giờ Việt Nam và kỳ mua. Kiểm không có ngày, quá hạn, trong kỳ và ngoài kỳ. Chỉ 12 đơn vị đúng hạn được trừ. |
| Seed thiếu nhà cung cấp | Thêm 3 bản ghi dev có mã ổn định. Kiểm đếm sau seed mới. |
| Thiếu vận hành cửa hàng | Bổ sung API, quyền settings.manage, audit, xử lý qua outbox, chống yêu cầu lặp, trang chủ quán và [hướng dẫn](docs/operator.md). |
| Báo cáo chọn nhầm liên kết khi bật AI | Chọn chính xác “Báo cáo” và thử lại cả ba kích thước. Lỗi prototype do thiếu tài liệu trong thư mục test biệt lập đã được khắc phục khi dựng lại fixture. |

## Các điều kiện chưa đạt

1. Tách bàn độc lập trong M06 chưa có, chia bill không chuyển món giữa hai bàn. Trạm chế biến M09 phụ thuộc mã danh mục DM06. M16 chặn giảm về 0 đồng, schema bill và invoice yêu cầu số dương. Không ép thu 1 đồng hoặc ghi giao dịch giả để vượt ràng buộc.
2. Cần xác minh đóng góp của 3 sinh viên, quy tắc duyệt PR ở remote và bằng chứng ký UAT. Kiểm thử responsive trên Chrome chưa thay thế điện thoại, camera, tablet hay máy in 58/80 mm.
3. T40 và P13-02 còn REVIEW. Kiểm tra phòng vệ cục bộ chưa bảo đảm không có lỗi nghiêm trọng. Cần xác minh cấu hình production, ClamAV, SMTP, ngân sách LLM, phê duyệt lưu giữ dữ liệu và merchant.
4. P13-03/04 có script tải Node, log, EXPLAIN, cảnh báo và số Lighthouse trước đây. Chưa có đủ bằng chứng k6 trên staging và dashboard Prometheus/Grafana theo §3. Drill trên dev báo staleBackup và 6 khoản unmatched cùng cảnh báo thử DRILL. Không tự đóng các khoản này. Xác minh với người giữ sổ trước khi dùng dữ liệu quán.
5. P13-05 khôi phục biệt lập từ bản mã hóa dev, đối chiếu tệp, số dư và 39 hóa đơn trong 36,5 giây, tuổi snapshot 2,746 giây khi bắt đầu. Chưa xác minh RPO lịch sao lưu hoặc lưu trữ ngoài máy. Drill không cập nhật mốc sao lưu định kỳ.
6. P13-06 còn REVIEW. Chạy scripts/release-test.js với SMOKE_PREVIOUS_TAG=aroma-smoke-e87f487a031a có sẵn tại máy. Tạo bản mới, chuyển backend, worker xuất và Nginx sang image trước rồi quay lại. Mỗi vòng kiểm HSTS, ba phản hồi 200 và API bàn 401. Dùng TLS tự ký, chung schema, chưa rollback migration hoặc worker tùy chọn trên staging.
7. P13-07 và P13-10 giữ BLOCKED. P13-08 chỉ có checklist. P13-09 còn giới hạn schema API. Xem [điều kiện pilot](docs/pilot.md). Chưa ký nghiệm thu hoặc phát hành.

## 22 module

| ID | Module | Mã đối chiếu | Nhận định |
|---|---|---|---|
| M01 | Tài khoản, RBAC và phiên | auth/service.js, auth/roles.js, Account.jsx | Đạt local, thư reset dùng kênh thử. |
| M02 | Dashboard | reports/metrics.js, Reports.jsx | KPI và drilldown đạt. |
| M03 | Sản phẩm | catalog/service.js, Products.jsx | CRUD, 26 dòng, cột, nhập và xuất. Kiểm riêng EDU. |
| M04 | Danh mục | catalog/routes.js, Products.jsx | Có CRUD và kiểm liên kết. Chưa có bằng chứng trọn bộ thao tác UI danh mục. |
| M05 | Size, topping | catalog/options.js, Options.jsx | Có ràng buộc và tính giá máy chủ. |
| M06 | Bàn và khu vực | orders/floor.js, Floor.jsx | Sửa giữ bàn, chờ thanh toán. Còn thiếu tách bàn riêng. |
| M07 | POS | orders/quote.js, Sale.jsx | Sửa thiếu tồn khi chung nguyên liệu, chạy lại quầy. |
| M08 | Đơn | orders/service.js, Counter.jsx | Có trạng thái từng món, version, lịch sử. |
| M09 | KDS | orders/events.js, Counter.jsx | Realtime và resync đạt. Trạm FOOD phụ thuộc mã danh mục DM06. |
| M10 | Thanh toán | payments/ledger.js, Checkout.jsx | Cash, webhook và PDF local. Thiếu merchant thật và bill 0 đồng. |
| M11 | Nguyên liệu | inventory/master.js, Inventory.jsx | Có đơn vị và quy đổi. Cần kiểm số liệu thật. |
| M12 | Công thức | inventory/recipe.js | Phiên bản, hao hụt, bản sao nháp. |
| M13 | Kho | inventory/ledger.js, stock.js | FEFO, kiểm kê, 8 giao dịch tranh chấp có 1 giữ thành công. |
| M14 | Nhập hàng | inventory/purchase.js | Nhận một phần, giá vốn, 3 nhà cung cấp dev. |
| M15 | Khách và điểm | people/loyalty.js | Ghi điểm và đảo khi hoàn, chưa nghiệm thu dữ liệu thực. |
| M16 | Khuyến mãi | people/promo.js | 5 kiểu, giới hạn sử dụng. Chưa chấp nhận tổng 0. |
| M17 | Ca và nhân sự | people/shift.js, People.jsx | Mở ca, chênh lệch và người duyệt độc lập. |
| M18 | Website và QR | public/session.js, shop/Table.jsx | Thử nhập mã bàn qua URL, chưa quét camera vật lý. |
| M19 | Báo cáo | reports/sales.js, Reports.jsx | Fixture 125.000 − 5.000 − 20.000 = 100.000 đồng. T44 qua mốc UTC+7. |
| M20 | AI | ai, ocr, forecast, ai-service/app | Đủ 5 luồng local. Đánh giá thực địa còn thiếu. |
| M21 | Tìm kiếm | search/search.js, search/fusion.js | ES lexical và SQL chạy thật. Hybrid tắt trong lượt đo này. |
| M22 | Thông báo | notifications/dispatch.js, Inbox.jsx | Đọc và chống trùng đạt, SMTP ngoài máy chưa xác minh. |

## 16 tiêu chí môn học

| ID | Mức | Kiểm chứng |
|---|---|---|
| EDU-01 | Chờ | Git và phân công trong kế hoạch chưa chứng minh đóng góp độc lập của 3 sinh viên. |
| EDU-02 | Đạt local | Login, đăng ký, thêm, sửa, thanh toán và nhập kho có xử lý biểu mẫu, lưu qua API. |
| EDU-03 | Đạt local | productFields trong catalog/service.js và headers trong formats.js chứa đủ 10 trường từ ProductID tới UpdateDate. |
| EDU-04 | Đạt local | products.js tạo 26 dòng, kiểm 10/10/6 và 15/11, ID không lặp. |
| EDU-05 | Đạt local | products.js kiểm tạo mới và mã trùng. crud.pw thao tác form. |
| EDU-06 | Đạt local | PATCH có version và trả xung đột, xác minh sửa trên Chrome. |
| EDU-07 | Đạt local | GET chi tiết, ảnh, mô tả và mốc ngày. Không dùng tên hàng để suy ra ID. |
| EDU-08 | Đạt local | CRUD, checkbox và bulk-delete nguyên tử qua products.js. Chưa chạy lại toàn bộ thao tác đa chọn trên thiết bị cảm ứng thật. |
| EDU-09 | Đạt local | SQL và ES tìm có dấu, bỏ dấu, mã và bộ lọc. Xem giới hạn bộ nhãn bên dưới. |
| EDU-10 | Đạt local | products.pw sao chép một món. audit-copy kiểm 6 dòng công thức nháp, tồn bằng 0. |
| EDU-11 | Đạt local | products.js kiểm sao chép đồng thời, replay và từ chối payload khác. Chưa chạy 3 checkbox trên từng thiết bị. |
| EDU-12 | Đạt local | transfer.pw nhập thật, xem trước, commit, tìm theo mã, xuất và đọc lại XLSX, CSV, JSON, XML. products.pw kiểm giá âm. |
| EDU-13 | Đạt local | products.pw bật cột Đơn vị, tải lại và kiểm tiêu đề. |
| EDU-14 | Đạt local | Chrome kiểm Alt+N/S/E/D/C/F/H/I/X, Esc và tránh mở form khi gõ trong ô tìm. Cần kiểm xung đột phím hệ điều hành trên thiết bị đích. |
| EDU-15 | Đạt demo | Có cả 5 luồng, phân biệt mô hình cục bộ, luật, dự phòng và fixture. Không có điểm LLM hoặc OCR thực địa. |
| EDU-16 | Đạt local | Vòng đời tài khoản, hóa đơn, cash, booking và liên hệ qua SMTP thử. QR trực tuyến chưa nghiệm thu. |

## 14 phase và 124 task

Dùng mã task để tra acceptance criteria trong §14. Mỗi dòng liên kết tới một điểm kiểm tra chính. Các tệp khác trong cùng module được ghi tên ngắn.

### P00

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P00-01 | Audit repo Aroma cũ nếu có, liệt kê implemented/missing/broken | M | [testing/environment.md](docs/testing/environment.md) · Greenfield theo chỉ đạo, kiểm môi trường và đối chiếu lại 22 module bên dưới. |
| P00-02 | Git repo/branch protection/PR template, issue IDs, coding standards | C | [workflows/ci.yml](.github/workflows/ci.yml) · Có PR và CI. Chưa tái xác minh bảo vệ nhánh, reviewer độc lập và issue từng task trên remote. |
| P00-03 | Wireframe 3 surfaces, route/navigation, design token | M | [srs/wireframes.html](docs/srs/wireframes.html) · Người dùng duyệt luồng, status.pw kiểm kích thước prototype. |
| P00-04 | ERD/migration base stores/settings, seed dev, data dictionary | T | [tests/database.js](backend/tests/database.js) · MySQL mới kiểm FK, unique, tiền tệ, checkout. |
| P00-05 | React/Vite/Express/FastAPI skeleton, lint/tests | T | [app/main.py](ai-service/app/main.py) · Vite build, Vitest, pytest và readiness thực tế. |
| P00-06 | Compose MySQL/Redis/Nginx + optional ES/AI profiles | T | [compose.yml](compose.yml) · Stack tách riêng có AI, ES, Redis và Nginx, DB nội bộ. |
| P00-07 | OpenAPI conventions, errors, logging/request ID, auth policy ADR | M | [scripts/api-docs.js](scripts/api-docs.js) · Đối chiếu catalogue route. Một số body chỉ mô tả object. |
| P00-08 | Threat model and payment/ES/AI provider feasibility spike | C | [testing/threat-model.md](docs/testing/threat-model.md) · Có phân tích rủi ro, chưa có quyền merchant thử nghiệm thật. |
| P00-09 | CI lint/build/test, dev seed; task board | M | [workflows/ci.yml](.github/workflows/ci.yml) · Có CI mẫu thành công trước audit, không suy ra CI nhánh này. |

### P01

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P01-01 | users/roles/permissions/user_roles/reset/refresh/audit migrations | T | [tests/identity.js](backend/tests/identity.js) · Kiểm danh tính và owner từ seed. |
| P01-02 | register/login/logout/hash/refresh rotation | T | [auth/service.js](backend/src/modules/auth/service.js) · auth.js kiểm login, refresh, logout. |
| P01-03 | reset/change password, revoke session, rate limits | T | [auth/routes.js](backend/src/modules/auth/routes.js) · Token hết hạn, dùng lại, hạn mức trong auth.js. Chưa giao SMTP thật. |
| P01-04 | permission middleware, store/object scope, last owner rule | T | [auth/roles.js](backend/src/modules/auth/roles.js) · identity.js và middleware từ chối truy cập sai quyền. |
| P01-05 | Login/register/reset/profile/session UI + guards | T | [features/Account.jsx](frontend/src/features/Account.jsx) · auth.pw kiểm vòng đời tài khoản và điều hướng. |
| P01-06 | Staff user/role UI, admin nav by permission | T | [features/Admin.jsx](frontend/src/features/Admin.jsx) · auth.pw kiểm quyền chủ quán. |
| P01-07 | Audit service/redaction, tests/security baseline | M | [auth/repository.js](backend/src/modules/auth/repository.js) · Có ghi audit, chưa bao phủ rò rỉ dữ liệu trên mọi nhánh lỗi. |

### P02

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P02-01 | Products/categories/variants/toppings/options/files migrations | T | [tests/catalog-schema.js](backend/tests/catalog-schema.js) · Kiểm schema danh mục, đối chiếu productFields. |
| P02-02 | CRUD category/product + detail, version conflict, soft delete/restore | T | [catalog/service.js](backend/src/modules/catalog/service.js) · products.js và crud.pw kiểm cập nhật, xóa, phục hồi. |
| P02-03 | MySQL normalized search, filters, pagination 10/15, sort | T | [tests/products.js](backend/tests/products.js) · Phân trang và tra cứu SQL. |
| P02-04 | Bulk delete and duplicate, unique code, audit, idempotency | T | [catalog/bulk.js](backend/src/modules/catalog/bulk.js) · Sao chép draft, bổ sung công thức qua audit-copy.js. |
| P02-05 | Upload/storage, file permissions, sanitized image | M | [catalog/images.js](backend/src/modules/catalog/images.js) · Có kiểm loại ảnh và xử lý ảnh. Chưa kiểm thiết bị tải ảnh thực. |
| P02-06 | Import XLSX/CSV/JSON/XML parser, template, preview/commit | T | [catalog/formats.js](backend/src/modules/catalog/formats.js) · formats.test kiểm parser, giới hạn và XML. |
| P02-07 | Export scope/async job formats, CSV safe | T | [catalog/export.js](backend/src/modules/catalog/export.js) · Kiểm vòng nhập xuất qua Chrome, bảng lớn qua products.js. |
| P02-08 | Product table/search/filter/page/sort/checkbox | T | [features/Products.jsx](frontend/src/features/Products.jsx) · products.pw kiểm bảng, chọn và sao chép. |
| P02-09 | Add/edit/detail/product trash/category/variant/topping forms | T | [features/Options.jsx](frontend/src/features/Options.jsx) · crud.pw kiểm luồng sản phẩm, chưa phủ mọi cấu hình tùy chọn. |
| P02-10 | Duplicate/bulk import-export UI + progress/error rows | T | [e2e/transfer.pw.js](e2e/transfer.pw.js) · Nhập, commit và xuất lại bốn định dạng, kiểm tên, giá và mã. |
| P02-11 | Column preferences, shortcuts and help, accessibility | T | [e2e/products.pw.js](e2e/products.pw.js) · Lưu cột và kiểm một phần phím tắt. |
| P02-12 | Full EDU-03..14 QA/checklist with fixture 26+ items | M | [testing/P02.md](docs/testing/P02.md) · Có ảnh 3 kích thước, xem EDU chi tiết. |

### P03

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P03-01 | ES settings/security, mapping alias, analyzer VN test | T | [search/index.js](backend/src/modules/search/index.js) · analyzer.js xác minh phân tích tiếng Việt. |
| P03-02 | Transactional outbox + worker/DLQ + event version | T | [search/events.js](backend/src/modules/search/events.js) · outbox.js và retry.js kiểm phiên bản và xử lý thất bại. |
| P03-03 | Backfill/reindex alias scripts, import/category fanout | T | [search/rebuild.js](backend/src/modules/search/rebuild.js) · CLI và worker dùng chung khóa rebuild, xem operations.pw. |
| P03-04 | Search repository BM25/exact/fuzzy/prefix/synonyms/range | T | [search/search.js](backend/src/modules/search/search.js) · search.js và relevance.js kiểm mã, từ khóa và giá. |
| P03-05 | Facets, suggestion, sort, hydration and MySQL fallback | T | [search/routes.js](backend/src/modules/search/routes.js) · Có hydrate, facet, gợi ý và fallback. Chưa ngắt ES thật lúc bán. |
| P03-06 | Search UI autocomplete/debounce, filters/range/highlight | T | [features/Search.jsx](frontend/src/features/Search.jsx) · search.pw kiểm dialog trên ba viewport. |
| P03-07 | Global search Ctrl+K permission-scoped resource adapters | M | [search/routes.js](backend/src/modules/search/routes.js) · Có phân quyền theo adapter. Chưa chứng minh mọi loại tài nguyên theo từng vai trò. |
| P03-08 | Benchmark lexical, index lag and outage/retry | M | [tests/search-load.js](backend/tests/search-load.js) · Có đo tải cũ, đo lại độ trễ đồng bộ. Chưa thử mất cả cụm. |

### P04

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P04-01 | Areas/tables/sessions/orders/items/history migrations | T | [tests/floor.js](backend/tests/floor.js) · Hai yêu cầu mở bàn, một thành công. |
| P04-02 | Session open/close/move/merge transactional service | T | [orders/floor.js](backend/src/modules/orders/floor.js) · Kiểm chuyển, ghép và đóng. Chưa có thao tác tách bàn độc lập. |
| P04-03 | Price calculator, options/toppings, snapshots and quote | T | [orders/quote.js](backend/src/modules/orders/quote.js) · quote.js và audit-floor.js kiểm giá và dùng chung nguyên liệu. |
| P04-04 | Order state machine item/order, confirm/cancel/add/complete | T | [orders/service.js](backend/src/modules/orders/service.js) · orders.js kiểm vòng đời, phiên bản và gửi lặp. |
| P04-05 | Socket auth rooms, outbox delivery, REST resync | M | [orders/events.js](backend/src/modules/orders/events.js) · Có outbox và resync. Cần thử lại mất mạng dài. |
| P04-06 | Floor map, table management, transfer UI | T | [counter/Floor.jsx](frontend/src/features/counter/Floor.jsx) · Bổ sung trạng thái đặt trước và chờ thanh toán. |
| P04-07 | POS menu/cart/variant/options/note/search, order submit | T | [counter/Sale.jsx](frontend/src/features/counter/Sale.jsx) · counter.pw kiểm giỏ và gửi đơn. |
| P04-08 | Order list/detail and item updates | M | [counter/Counter.jsx](frontend/src/features/counter/Counter.jsx) · Có trạng thái, xem chi tiết. Chưa xác minh mọi bộ lọc. |
| P04-09 | KDS station board/timer/start/ready/serve | T | [e2e/counter.pw.js](e2e/counter.pw.js) · POS và KDS qua trình duyệt. Phân trạm còn gắn mã DM06. |
| P04-10 | QA order+KDS+race tests; inventory adapter contract | T | [tests/reservation.js](backend/tests/reservation.js) · Kiểm luồng giữ kho, chuyển trạng thái và tranh chấp. |

### P05

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P05-01 | Bills/payment attempts/transactions/allocations/refunds/webhook/invoice migrations | T | [tests/payment-schema.js](backend/tests/payment-schema.js) · Kiểm khóa duy nhất và ràng buộc. |
| P05-02 | Bill locking/split allocation totals and version | T | [payments/bills.js](backend/src/modules/payments/bills.js) · bills.js kiểm chia tổng dương, khóa bill. |
| P05-03 | Payment provider interface, cash/manual, shift placeholder | T | [payments/counter.js](backend/src/modules/payments/counter.js) · cash.js kiểm tiền mặt và tiền thừa. |
| P05-04 | payOS adapter create/status/cancel with official SDK/config | T | [payments/payos.js](backend/src/modules/payments/payos.js) · payos.js dùng SDK với fixture offline. |
| P05-05 | QR checkout API, CREATING/PENDING/expiry/retry | T | [payments/attempts.js](backend/src/modules/payments/attempts.js) · attempts.js kiểm số phải trả và gửi lặp. |
| P05-06 | Signed webhook, event dedupe, txn + invoice + outbox | T | [payments/evidence.js](backend/src/modules/payments/evidence.js) · webhook.js kiểm chữ ký, replay và phát hành hóa đơn. |
| P05-07 | Reconciliation worker, over/under/late handling, refund | T | [payments/resolve.js](backend/src/modules/payments/resolve.js) · payment-race.js và refunds.js xử lý ngoại lệ. Chưa đối soát ngân hàng thật. |
| P05-08 | Checkout UI cash/QR/amount/expiry, socket status + poll | C | [counter/Checkout.jsx](frontend/src/features/counter/Checkout.jsx) · Có QR, poll và socket. Thiếu giao dịch staging hoặc sandbox được xác nhận. |
| P05-09 | Invoice template 58/80mm, PDF/print, history | T | [payments/invoices.js](backend/src/modules/payments/invoices.js) · Có PDF 58/80 và in lại, chưa thử máy in. |
| P05-10 | Reconcile/refund UI, permission approval/reason | M | [counter/Finance.jsx](frontend/src/features/counter/Finance.jsx) · Có giao diện lý do và duyệt, cần UAT phân quyền. |
| P05-11 | Payment contract/race/retry/provider outage QA | T | [tests/payment-race.js](backend/tests/payment-race.js) · Kiểm hợp đồng offline và sổ tiền. Chưa có sự cố nhà cung cấp thật. |

### P06

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P06-01 | Ingredients/unit conversions/stock items/balance/lot/ledger migrations | T | [tests/stock-schema.js](backend/tests/stock-schema.js) · Số dư và ràng buộc tồn. |
| P06-02 | Recipe version/snapshot/variant+topping & availability | T | [inventory/recipe.js](backend/src/modules/inventory/recipe.js) · recipe.js và audit-copy kiểm phiên bản, số lượng khả dụng. |
| P06-03 | Reserve/consume/release/waste transaction and FEFO | T | [inventory/ledger.js](backend/src/modules/inventory/ledger.js) · stock.js kiểm giữ, trừ, giải phóng theo lô. |
| P06-04 | Stock receive/issue/adjust/count, audit/reconcile | T | [inventory/stock.js](backend/src/modules/inventory/stock.js) · Kiểm xuất, nhập và kiểm kê trong stock.js. |
| P06-05 | Supplier/PO/receipt partial workflow/costing | T | [inventory/purchase.js](backend/src/modules/inventory/purchase.js) · po.js kiểm nhận từng phần, bổ sung seed nhà cung cấp. |
| P06-06 | Migrate temporary quantity to stock/recipe, activation guards | T | [tests/stock-migrate.js](backend/tests/stock-migrate.js) · Kiểm chuyển số lượng tạm và nguồn tồn. |
| P06-07 | Ingredients/recipe management UI, unit conversions/lot | M | [counter/Inventory.jsx](frontend/src/features/counter/Inventory.jsx) · Có form công thức và nguyên liệu, chưa kiểm riêng xem trước mọi chi phí. |
| P06-08 | Inventory balances/ledger/stocktake/waste UI | T | [e2e/inventory.pw.js](e2e/inventory.pw.js) · Kiểm số dư và thao tác kho. |
| P06-09 | Supplier/PO/receipt UI | M | [inventory/routes.js](backend/src/modules/inventory/routes.js) · UI và API nhập hàng có mặt, kiểm nhận từng phần ở service. |
| P06-10 | Integrate inventory alert/index fanout/POS disable | T | [tests/monitor.js](backend/tests/monitor.js) · Kiểm hết hạn, cảnh báo và cập nhật khả dụng. |
| P06-11 | Concurrency/stress and cost reconciliation tests | T | [tests/stock-race.js](backend/tests/stock-race.js) · Tranh chấp và bất biến tồn. Chưa tải dài. |

### P07

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P07-01 | Customer/loyalty/tier/promotion/employee/shift schema | M | [people/routes.js](backend/src/modules/people/routes.js) · Đối chiếu bảng khách, hạng, ca và khuyến mãi. |
| P07-02 | Points ledger/tier and refund reversal | T | [people/loyalty.js](backend/src/modules/people/loyalty.js) · promo.js kiểm điểm, sổ điểm và đảo giao dịch. |
| P07-03 | Promotion eligibility/calculation/usage reservation/stacking | C | [people/promo.js](backend/src/modules/people/promo.js) · Có 5 kiểu ưu đãi, chặn trường hợp giảm hết 100% giá trị đơn. |
| P07-04 | Shift open/cash movements/close/variance reconcile | T | [people/shift.js](backend/src/modules/people/shift.js) · Kiểm ca qua checkout và tiền mặt. Chưa tái chạy đủ chênh lệch cuối ca. |
| P07-05 | Customer list/detail/tier/promo UI | T | [counter/People.jsx](frontend/src/features/counter/People.jsx) · people.pw kiểm thao tác nhân sự và khách. |
| P07-06 | Employee/shift UI and permissions | M | [people/routes.js](backend/src/modules/people/routes.js) · Có phân quyền và đóng ca. Chưa nghiệm thu từng vai trò trên máy thật. |
| P07-07 | POS apply member/voucher, loyalty/race QA | T | [tests/promo.js](backend/tests/promo.js) · Giới hạn sử dụng và điểm, xem giới hạn bill 0 đồng. |

### P08

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P08-01 | Public API active menu/detail/availability | T | [public/routes.js](backend/src/modules/public/routes.js) · shop.pw kiểm menu và chi tiết đang bán. |
| P08-02 | QR table session scoped token verify/expiry/rate limit | T | [public/session.js](backend/src/modules/public/session.js) · guest.js kiểm mã và phạm vi phiên. |
| P08-03 | Guest order submit/accept/track/checkout scoped | T | [public/orders.js](backend/src/modules/public/orders.js) · table.pw kiểm quét, duyệt và theo dõi. |
| P08-04 | Reservation overlap/no-show/contact APIs | T | [public/booking.js](backend/src/modules/public/booking.js) · booking.js kiểm hết hạn và liên hệ, audit-floor kiểm giữ bàn. |
| P08-05 | Home/menu/detail/mobile search/filter and cart UI | T | [shop/Shop.jsx](frontend/src/features/shop/Shop.jsx) · shop.pw kiểm ở 360, 768, 1280. |
| P08-06 | QR scan landing/order status/checkout UI reuse | T | [shop/Table.jsx](frontend/src/features/shop/Table.jsx) · table.pw kiểm đặt và hóa đơn, phần payOS dùng fixture. |
| P08-07 | Customer account/history/loyalty/booking/contact | T | [shop/Member.jsx](frontend/src/features/shop/Member.jsx) · table.pw kiểm lịch sử, đặt bàn và liên hệ ở 360px. |
| P08-08 | Guest security/end-to-end UAT | C | [e2e/table.pw.js](e2e/table.pw.js) · Đã thử trình duyệt, thiếu UAT tại quán. |

### P09

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P09-01 | Report query service metric definitions/date/filter | T | [reports/metrics.js](backend/src/modules/reports/metrics.js) · reports.js kiểm dữ liệu theo kỳ. |
| P09-02 | Expense and profit/COGS/payment/shift/supplier reports | T | [reports/sales.js](backend/src/modules/reports/sales.js) · Đối chiếu doanh thu và chi phí trên fixture. |
| P09-03 | Report export job, pagination, access controls | T | [reports/export.js](backend/src/modules/reports/export.js) · reports.pw kiểm tải Excel. Chưa thử xuất lớn. |
| P09-04 | Dashboard KPI/charts/drilldown | T | [counter/Reports.jsx](frontend/src/features/counter/Reports.jsx) · Kiểm tải lại KPI và drilldown. |
| P09-05 | Report screens and Excel export | T | [e2e/reports.pw.js](e2e/reports.pw.js) · Đã sửa locator khi bật trợ lý, xác nhận XLSX. |
| P09-06 | Notification schema/outbox routing/dedupe | T | [notifications/dispatch.js](backend/src/modules/notifications/dispatch.js) · notices.js kiểm điều phối và chống trùng. |
| P09-07 | Inbox/unread/socket/browser opt-in, critical email | C | [features/Inbox.jsx](frontend/src/features/Inbox.jsx) · Kiểm đọc thông báo, chưa xác nhận giao mail thật và quyền trình duyệt ngoài Chrome. |
| P09-08 | Daily alerts low stock/expiry/reconcile/backup/shift | M | [notifications/daily.js](backend/src/modules/notifications/daily.js) · Có lịch kiểm tra. Chưa theo dõi đủ chu kỳ ngày thực tế. |
| P09-09 | Cross-report & notification QA | T | [tests/notices.js](backend/tests/notices.js) · Kiểm scope và báo cáo, không bao gồm SMTP. |

### P10

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P10-01 | AI provider adapter, budget/timeout/tool schema/flags | T | [ai/provider.js](backend/src/modules/ai/provider.js) · provider.js kiểm ngân sách và fallback, chưa gọi LLM trả phí. |
| P10-02 | Embedding service/version/mapping, batch indexing | M | [app/embeddings.py](ai-service/app/embeddings.py) · Có model version và vector. Kiểm tra trọng số phụ thuộc môi trường. |
| P10-03 | Hybrid RRF (native or app), hard filters + hydration | M | [search/fusion.js](backend/src/modules/search/fusion.js) · Có RRF, benchmark trước chưa cho thấy lợi ích nên mặc định tắt. |
| P10-04 | Rule + LLM structured NL parser validated/resolve | T | [ai/natural.js](backend/src/modules/ai/natural.js) · natural.js kiểm ràng buộc giá và điều kiện xung đột. |
| P10-05 | Chatbot prompt/tool orchestration, safe cart preview | T | [ai/chat.js](backend/src/modules/ai/chat.js) · chat.js kiểm dữ liệu món và giỏ cần xác nhận. |
| P10-06 | Chat UI/feedback + natural search UI | T | [e2e/advisor.pw.js](e2e/advisor.pw.js) · UI hỏi đáp, phản hồi và tra cứu. |
| P10-07 | Prompt injection, relevance and budget evaluation | C | [testing/P10-rubric.md](docs/testing/P10-rubric.md) · Đã được duyệt chung, chưa có tỷ lệ chấm thủ công hoặc mẫu độc lập đủ rộng. |

### P11

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P11-01 | Python OCR image/PDF preprocess/extract, private API | T | [app/ocr.py](ai-service/app/ocr.py) · pytest trong Docker xử lý fixture ảnh và PDF. |
| P11-02 | Node OCR job queue/storage/extraction schema | T | [ocr/extract.js](backend/src/modules/ocr/extract.js) · ocr-retry.js và Chrome kiểm trạng thái job. |
| P11-03 | Match supplier/ingredient, unit normalize, total/duplicate validation | T | [ocr/review.js](backend/src/modules/ocr/review.js) · ocr-validation.js kiểm tổng và chuẩn hóa. |
| P11-04 | OCR review UI editable fields/source image | T | [e2e/ocr.pw.js](e2e/ocr.pw.js) · Đối chiếu ảnh, sửa trước khi xác nhận. |
| P11-05 | OCR draft-to-PO/receipt integration | T | [ocr/draft.js](backend/src/modules/ocr/draft.js) · ocr-confirm.js kiểm PO nháp, không nhập kho tự động. |
| P11-06 | Business assistant report tools scoped/read-only | T | [ai/business.js](backend/src/modules/ai/business.js) · business.js so sánh kết quả service chỉ đọc. |
| P11-07 | Business chat UI cited report/filter/drill-down | T | [e2e/business.pw.js](e2e/business.pw.js) · Kiểm dẫn nguồn và giữ khoảng ngày. |
| P11-08 | OCR dataset/assistant evaluation & PII security | C | [testing/P11.md](docs/testing/P11.md) · Thiếu tập hóa đơn thực đã ẩn danh, ClamAV và phê duyệt dữ liệu. |

### P12

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P12-01 | Dataset export per variant/date, stockout/holiday flags | T | [forecast/data.js](backend/src/modules/forecast/data.js) · demand.js kiểm ngày thiếu, hết hàng và ẩn danh. |
| P12-02 | Python baseline/seasonal rolling backtest | T | [app/demand.py](ai-service/app/demand.py) · pytest kiểm backtest theo thời gian và baseline. |
| P12-03 | Train optional ML model, compare/choose fallback | T | [app/forecast.py](ai-service/app/forecast.py) · Có so sánh mô hình trên chuỗi tổng hợp, chưa chứng minh tốt hơn trên quán. |
| P12-04 | Forecast job/version/metrics persistence/predict | T | [forecast/run.js](backend/src/modules/forecast/run.js) · Chrome và worker ghi dự báo cùng phiên bản. |
| P12-05 | Convert forecasts to ingredient recommendation | T | [forecast/recommend.js](backend/src/modules/forecast/recommend.js) · audit-inbound kiểm ETA, tồn khả dụng và kỳ mua. |
| P12-06 | Forecast dashboard actual/prediction/horizon/limitations | T | [e2e/forecast.pw.js](e2e/forecast.pw.js) · Xem lịch sử, dự báo và khuyến nghị, không tạo PO. |
| P12-07 | Insufficient data and synthetic demo evaluation | T | [testing/P12.md](docs/testing/P12.md) · Kiểm thiếu lịch sử và ghi nhãn dữ liệu tổng hợp. |

### P13

| Task | Phạm vi | Mức | Chứng cứ và giới hạn |
|---|---|---|---|
| P13-01 | Regression all EDU/BR/test cases, fix bugs | C | [testing/P13.md](docs/testing/P13.md) · Có ma trận T01–48, mức bằng chứng không đồng đều. Xem ngoại lệ bên dưới. |
| P13-02 | Security review RBAC/CSRF/XSS/SQLi/upload/AI/secrets | C | [testing/threat-model.md](docs/testing/threat-model.md) · Có kiểm tra phòng vệ cục bộ. Chưa có đánh giá độc lập toàn hệ thống. |
| P13-03 | Load/DB EXPLAIN/ES benchmark/frontend Lighthouse | M | [scripts/load.js](scripts/load.js) · Có số đo HTTP, EXPLAIN, ES và Lighthouse cũ. Chưa chạy lại k6 trên staging. |
| P13-04 | Monitoring/alerting/structured logs/health/runbooks | C | [monitoring/check.js](infra/monitoring/check.js) · Có drill, chưa có bằng chứng dashboard Prometheus và Grafana vận hành. |
| P13-05 | Backup scripts and isolated restore drill | T | [backup/index.js](scripts/backup/index.js) · Sao lưu và khôi phục biệt lập, chưa kiểm bản sao ngoài máy. |
| P13-06 | Prod compose/HTTPS/staging CI/CD/releases/rollback | C | [scripts/release-test.js](scripts/release-test.js) · Kiểm HTTPS và chuyển image cục bộ. Thiếu CI/CD staging. |
| P13-07 | UX/accessibility/mobile/tablet/print device UAT | B | [docs/pilot.md](docs/pilot.md) · Cần thiết bị, máy in và người ký UAT. |
| P13-08 | Provider acceptance/legal/privacy/merchant go-live checklist | M | [docs/pilot.md](docs/pilot.md) · Có checklist và các mục chặn, chưa duyệt go-live. |
| P13-09 | Docs OpenAPI, ERD, admin/operator user guide and demo script | M | [openapi/v1.json](docs/openapi/v1.json) · Đồng bộ route, ERD, bổ sung hướng dẫn demo. Cần đặc tả payload còn chung chung. |
| P13-10 | Pilot release and feedback triage | B | [docs/pilot.md](docs/pilot.md) · Chưa pilot thật, không phát hành. |
