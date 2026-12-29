# AROMA COFFEE — MASTER PLAN V2.0

**Tên đề tài:** Xây dựng hệ thống quản lý và vận hành quán cà phê thông minh tích hợp AI, Elasticsearch và thanh toán QR tự động.  
**English:** Intelligent Coffee Shop Management and POS System with AI, Elasticsearch and Automated QR Payments.  
**Phiên bản:** 2.0 — 29/12/2026  
**Đối tượng:** Nhóm 3 sinh viên môn Ngôn ngữ kịch bản; developer, QA và người vận hành quán.  
**Trạng thái:** Đặc tả mục tiêu phát triển, chưa phải chứng nhận hệ thống đã hoạt động.  
**Nguồn sự thật:** Tài liệu này thay thế Master Plan V1.0; API, migration và ADR được bổ sung trong repository phải tuân theo các quy tắc dưới đây.

## 0. Cách sử dụng tài liệu với AI coding

- Phát triển **toàn bộ 22 module, 14 phase (0–13), 5 hướng AI**. Không bỏ tính năng đã cam kết để đổi lấy giao diện mẫu.
- Mỗi phase có backlog, dependencies, tiêu chí nghiệm thu. AI coding chỉ xử lý task được giao, đọc code/migration/test hiện có trước khi sửa; không ghi đè nghiệp vụ đã chạy.
- Nếu đã có repo Aroma Coffee JavaScript, ưu tiên tái sử dụng code, dữ liệu, migration và test; Phase 0 phải audit thực tế, không giả định chức năng cũ hoàn chỉnh.
- Mỗi task: xác định impacted files, business rules, API/DB thay đổi; viết migration tiến tới (không sửa migration đã áp dụng), test, thực thi test và cập nhật docs.
- Không thay mock bằng kết quả giả thành công. Mock/sandbox phải có nhãn, chỉ bật ở dev/test; môi trường production fail closed nếu thiếu khóa cần thiết.
- Không tạo secret, tài khoản thật, webhook thật, dữ liệu cá nhân thật trong Git. Không chạy migration destructive trên production.
- Mỗi PR chỉ chứa phạm vi task, có review, không bỏ qua lỗi test bằng cách tắt kiểm tra. Nếu quyết định kiến trúc thay đổi, ghi ADR nêu lý do và ảnh hưởng.
- DoD chung của từng task: code + validation + authorization + migration nếu cần + test happy path/error/concurrency nếu liên quan + OpenAPI + README/changelog; cung cấp lệnh chạy và bằng chứng.
- Ưu tiên nghiệp vụ, bảo mật, tính nhất quán hơn số màn hình. Các mục tiêu dưới đây là acceptance target, không phải số liệu đã benchmark.

**Prompt mẫu giao task:**

```text
Đọc MASTER_PLAN.md, README và các ADR. Audit source hiện tại.
Thực hiện task Pxx-yy duy nhất. Giữ nguyên API đã cam kết hoặc đề xuất migration tương thích.
Viết test trước/đồng thời; chạy lint, test, build và ghi kết quả thực tế.
Không bỏ qua RBAC, transaction, idempotency, audit log.
Cuối cùng báo file thay đổi, test pass/fail, rủi ro còn lại, bước tiếp theo.
Không phát hành production hoặc sử dụng khóa thật khi chưa được phê duyệt.
```

## 1. Phạm vi, mục tiêu và quyết định nền tảng

### 1.1 Mục tiêu

- Website khách hàng: khám phá menu, tìm món, đặt bàn, gọi món QR, theo dõi đơn, thanh toán, loyalty, liên hệ, chatbot.
- Ứng dụng nội bộ: POS, KDS/quầy pha chế, kho, mua hàng, nhân sự, quản trị, báo cáo, AI assistant.
- Một quán vừa/nhỏ là phạm vi nghiệm thu V2.0. Thiết kế có store_id và cấu hình cửa hàng để có đường mở rộng, nhưng không tuyên bố đã hỗ trợ SaaS/đa chi nhánh đầy đủ.
- Hoàn thiện bán hàng end-to-end, đồng bộ realtime và đối soát QR; dữ liệu vẫn nhất quán khi các dịch vụ tìm kiếm/AI mất kết nối.
- Tối thiểu có staging, backup phục hồi được, user acceptance test (UAT) và quy trình triển khai.
- Backlog V2.x/V3: đa chi nhánh và chuyển kho, kế toán/lương đầy đủ, hóa đơn điện tử theo yêu cầu pháp lý, tích hợp giao vận, thiết bị POS, offline POS có giải quyết xung đột, PWA offline nâng cao, mobile native/SaaS.

### 1.2 Giả định và ràng buộc

- Nhóm 3 người, 16 tuần là baseline ước lượng; điều chỉnh sau khi audit repo và xác nhận lịch học. Không cắt 11 nhóm yêu cầu Product hay 5 AI đã chốt; có thể triển khai theo mức tối thiểu vận hành được rồi nâng chất lượng.
- VND: API và DB lưu số tiền nguyên VND; không dùng float để tính tiền. Giá vốn có thể là DECIMAL độ chính xác cao; làm tròn khi xuất số tiền theo quy tắc nhất quán.
- Múi giờ nghiệp vụ Asia/Ho_Chi_Minh, lưu thời điểm UTC; báo cáo dùng khoảng [from,to) theo ngày địa phương.
- Thanh toán QR động dùng payOS adapter; có cash và xác nhận chuyển khoản thủ công có audit làm phương án dự phòng. Cần tài khoản merchant, điều kiện tích hợp, phí và môi trường thử của nhà cung cấp trước khi vận hành thật.
- Hóa đơn nội bộ khác hóa đơn điện tử pháp lý. Trước go-live xác nhận nghĩa vụ tại Việt Nam với đơn vị chuyên môn/nhà cung cấp hợp lệ; không tự coi PDF POS là hóa đơn thuế.
- AI/OCR/forecast phụ thuộc dữ liệu, ngân sách dịch vụ, độ chính xác và hạ tầng; tất cả phải có fallback không làm gián đoạn POS.
- Không làm bản sao giao diện sản phẩm độc quyền; thiết kế thương hiệu Aroma Coffee riêng.

## 2. Ma trận đối chiếu yêu cầu môn học

| ID | Yêu cầu | Implement | Bằng chứng nghiệm thu | Phase |
|---|---|---|---|---|
| EDU-01 | Nhóm 3 sinh viên | Phân công A/B/C, Git PR | Commit, review, báo cáo đóng góp | 0–13 |
| EDU-02 | Ít nhất 5 form | Login, register, product create/edit, detail, checkout, contact và các form khác | Demo các form validate + lưu DB | 1–8 |
| EDU-03 | ProductID, ProductName, PathImage, ProductType, Quantity, Unit, Price, Description, CreateDate, UpdateDate | Product DTO đủ trường, mapping DB rõ ràng | Schema, GET detail, export | 2 |
| EDU-04 | Phân trang 10–15 item/trang | Server pagination mặc định 10, chọn 15 | 26 bản ghi: 10/10/6 hoặc 15/11 | 2 |
| EDU-05 | Thêm | POST product | Hợp lệ 201, trùng mã 409 | 2 |
| EDU-06 | Cập nhật | PATCH product | Validate, stale version 409, reload | 2 |
| EDU-07 | Chi tiết | GET product/:id | Đủ ảnh, giá, ngày, mô tả | 2 |
| EDU-08 | Xóa 1 và nhiều bằng checkbox | DELETE và bulk-delete | Confirm, soft-delete, lịch sử đơn còn nguyên | 2 |
| EDU-09 | Tìm tên/mô tả/mã | Search MySQL, ES | Có dấu/không dấu, lọc giá, fuzzy | 2–3 |
| EDU-10 | Sao chép 1 | POST duplicate | Mã mới, ID mới, draft, không sao chép tồn | 2 |
| EDU-11 | Sao chép nhiều | POST bulk-duplicate | 3 chọn → 3 draft mới, atomic | 2 |
| EDU-12 | Import/export Excel/JSON/XML... | XLSX, CSV, JSON, XML | Preview, validation, commit, round-trip | 2 |
| EDU-13 | Ẩn/hiện cột table | Column preference theo user | Reload, reset, checkbox cột | 2 |
| EDU-14 | Phím tắt CRUD | Alt+N/S/E/D/C/F/H/I/X; Esc | Test modal, input, trình duyệt | 2 |
| EDU-15 | AI (không AI tối đa 9 theo đề) | Chatbot, OCR, assistant, forecast, AI search | Demo có dữ liệu thật/ghi rõ dữ liệu giả lập, test | 10–12 |
| EDU-16 | Hóa đơn, thanh toán, đăng ký, đăng nhập, liên hệ | M01/M10/M18 | Workflow đăng nhập, checkout, invoice, contact | 1,5,8 |

**Điểm chặn:** Phase 2 phải hoàn tất Product cơ bản không phụ thuộc ES. Phase 3 bổ sung thông minh; Phase 10–12 hoàn thiện AI. Điểm số do giảng viên quyết định.

## 3. Kiến trúc và stack

| Lớp | Lựa chọn |
|---|---|
| Web | JavaScript ES modules, React + Vite, Ant Design, Tailwind dùng giới hạn nhất quán |
| State | TanStack Query (server state), Zustand (client state), React Router |
| Backend | Node.js bản LTS được pin, Express, Sequelize + migration, mysql2 |
| DB | MySQL 8.x tương thích, InnoDB, utf8mb4, strict SQL mode |
| Search | Elasticsearch phiên bản pin tương thích client; BM25, dense_vector/kNN, rank fusion |
| Async | Redis + BullMQ, transactional outbox, worker retry/DLQ |
| Realtime | Socket.IO, authenticated rooms, DB là nguồn sự thật |
| AI | Node orchestrator + provider LLM/embedding; Python FastAPI cho OCR/forecast/embedding tùy adapter |
| OCR | Tesseract/PaddleOCR, lựa chọn sau benchmark tiếng Việt; image/PDF pipeline |
| Forecast | pandas, scikit-learn, baseline seasonal/moving average; Holt-Winters/XGBoost nếu có lợi |
| Payment | payOS adapter + webhook; manual/cash provider |
| API/Test | OpenAPI 3.x, Zod/Joi, Vitest/Jest, Supertest, Playwright, pytest, load test k6 |
| Ops | Docker Compose, Nginx HTTPS, GitHub Actions, Prometheus/Grafana, GoAccess tùy chọn |
| File storage | Dev volume; production private object storage hoặc volume có backup; ảnh menu public qua URL kiểm soát |

Chọn **Modular Monolith**: backend Node giữ toàn bộ transaction nghiệp vụ; AI service chỉ tính toán, không sửa DB trực tiếp; Redis, ES không là source of truth. Không phân tán transaction kho/thanh toán qua microservices. Phiên bản dependency pin bằng lockfile; chọn phiên bản có hỗ trợ bảo mật và kiểm tra license trước khi merge.

```mermaid
flowchart TD
  C[Customer Web / QR] --> N[Nginx HTTPS]
  P[POS / KDS] --> N
  A[Admin Web] --> N
  N --> F[React static app]
  N --> B[Node Express REST + Socket.IO]
  B --> D[(MySQL)]
  B --> R[(Redis)]
  B --> S[(Elasticsearch)]
  B --> AI[FastAPI OCR / Forecast / Embeddings]
  B --> L[LLM provider]
  B --> PAY[payOS]
  PAY -->|Verified webhook| B
  D --> W[Outbox Worker]
  W --> R
  W --> S
  W --> B
  B --> O[Private object storage]
```

### 3.1 Cấu trúc repository

```text
aroma-coffee/
  frontend/src/{app,routes,layouts,components,features,hooks,services,stores,utils,assets}/
  backend/src/{config,middlewares,modules,database,workers,sockets,utils}/
  backend/src/modules/<module>/{routes,controller,service,repository,model,validator}/
  backend/{migrations,seeders,tests}/
  ai-service/app/{api,ocr,forecast,embeddings,schemas,config}/
  ai-service/tests/
  infra/{nginx,elasticsearch,monitoring}/
  scripts/{backup,restore,seed,reindex}/
  docs/{adr,srs,erd,openapi,runbooks,testing}/
  .github/workflows/
  compose.yml
  compose.prod.yml
  .env.example
  MASTER_PLAN.md
  README.md
```

### 3.2 Quy chuẩn code

- JavaScript chính; TypeScript không bắt buộc, dùng JSDoc/validation rõ ràng. Python chỉ AI service.
- Router → auth/permission → validator → controller → service (transaction) → repository; không để business logic trong controller hay UI.
- Service nào sở hữu dữ liệu, module khác gọi service; hạn chế truy vấn chéo tùy ý. Socket event chỉ phát sau commit thông qua outbox.
- Chuẩn camelCase JSON, snake_case DB; API version /api/v1. ID BIGINT serialize string để tránh mất độ chính xác trong JS.
- Các biến VND là integer, kiểm tra safe integer, DB BIGINT; quantity DECIMAL, dùng decimal library/chuỗi decimal, không cộng trừ float.
- Sử dụng logger JSON (requestId, action, duration, status), redaction, migration version/checksum; eslint/prettier; npm ci.
- UI accessibility: keyboard navigation, focus trap, label, contrast, trạng thái loading/empty/error, confirm destructive actions, touch target đủ lớn.
- Feature flags: PAYMENT_PAYOS, SEARCH_ES, SEARCH_HYBRID, AI_CHAT, AI_OCR, AI_BUSINESS, AI_FORECAST, AI_NL_SEARCH. Không bật mock ở production.

## 4. Vai trò, quyền và phạm vi truy cập

| Role | Quyền chính | Giới hạn |
|---|---|---|
| OWNER | Toàn bộ nghiệp vụ cửa hàng, roles, cấu hình, audit, báo cáo | Không xóa giao dịch kế toán; không tự khóa admin cuối |
| MANAGER | Product, kho, mua hàng, đơn, hoàn tiền theo hạn mức, nhân viên, reports | Không thay owner/secret hệ thống |
| CASHIER | POS, bàn, đơn, payment, invoice, chốt ca | Không sửa giá vốn, role, xóa giao dịch |
| WAITER | Bàn, tiếp nhận đơn, phục vụ, gửi yêu cầu thanh toán | Không tự xác nhận đã nhận tiền |
| BARISTA | KDS, trạng thái món, xem ghi chú | Không sửa giá, payment, khách hàng |
| CUSTOMER | Menu, giỏ, order/session của mình, booking, loyalty, contact | Không xem đơn người khác, kho, nội bộ |
| Guest | Menu công khai, QR session giới hạn, liên hệ | Không quản trị hoặc xem PII |

Permission codes: auth.self, product.read/create/update/delete/duplicate/import/export, category.manage, variant.manage, table.read/manage, reservation.manage, order.create/read/update/cancel, order.own, kitchen.read/update, payment.create/confirm/refund/reconcile, invoice.read/print, ingredient.manage, recipe.manage, stock.read/receive/issue/adjust/count, supplier.manage, purchase.manage, customer.read/manage, loyalty.manage, promotion.manage, employee.manage, shift.open/close/reconcile, report.read/export, ai.chat/ocr/business/forecast, search.global, notification.read, audit.read, settings.manage, role.manage.

Áp dụng deny-by-default, chức năng và đối tượng (store/session/customer/ca làm); không dựa trên UI ẩn button. Kiểm tra quyền lại trên Socket.IO room, export, import và background job. Audit thay role, refund, điều chỉnh kho, giá, ca.

## 5. Danh mục 22 module (scope V2.0)

| Module | Mục tiêu | Phase chính |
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

### M01 — Authentication & Authorization

- Đăng ký khách hàng, login/logout, reset mật khẩu, đổi mật khẩu, hồ sơ, quản lý phiên/thiết bị. Nhân viên được tạo bởi người có quyền; không nhận role từ client đăng ký.
- Access token ngắn hạn (đề xuất 15 phút), refresh token rotation (đề xuất 7 ngày), refresh hash trong DB; HttpOnly Secure SameSite cookie, CSRF theo mô hình cookie. Thu hồi phiên khi đổi mật khẩu, khóa tài khoản hoặc reuse refresh token. bcrypt với cost benchmark, rate limit login/reset, phản hồi chung tránh enumeration.
- UI permission-aware; backend kiểm tra quyền và user active mỗi thao tác cần thiết (token version/role invalidation).
- AC: customer không truy cập admin; token hết hạn refresh được một lần; reuse bị thu hồi; không khóa/hạ quyền owner cuối; reset token một lần, hết hạn.

### M02 — Dashboard

- Chọn khoảng ngày/khu vực; doanh thu thuần, số đơn đã trả, AOV, tiền theo phương thức, bàn đang dùng, nguyên liệu thấp, cảnh báo ca, top món, giờ cao điểm, log gần đây.
- KPI lấy từ service báo cáo cùng định nghĩa; skeleton, empty và stale time; drill-down về order/report. Không gửi dữ liệu nhạy cảm cho người không có quyền.
- AC: fixture doanh thu 350k, refund 50k → thuần 300k; dashboard khớp report; lọc ngày địa phương đúng.

### M03 — Product Management (trọng tâm)

**API DTO tương thích tên trường đề bài:**

| Field đề bài | DB | Kiểu / quy tắc |
|---|---|---|
| ProductID | id | BIGINT PK, JSON string |
| ProductName | name | 1–160 ký tự |
| PathImage | image_key | URL trả về có kiểm soát; file key |
| ProductType | category_id | FK danh mục |
| Quantity | quantity | DECIMAL không âm; khả dụng |
| Unit | unit | ly/chai/phần/cái |
| Price | price_vnd | integer VND >= 0 |
| Description | description | text tối đa 2.000 ký tự |
| CreateDate | created_at | ISO 8601 UTC |
| UpdateDate | updated_at | ISO 8601 UTC |

Bổ sung code unique per store, tracking_mode (STOCK/RECIPE), cost_price, status DRAFT/ACTIVE/INACTIVE, version, deleted_at, tags, allergen metadata. JSON camelCase productId/productName/pathImage/productType/quantity/unit/price/description/createDate/updateDate; file export dùng header đề bài.

**Quy ước Quantity:** Với hàng đóng gói STOCK, số lượng lấy từ tồn thành phẩm, thay đổi qua chứng từ kho; lúc khởi tạo có thể ghi điều chỉnh opening stock. Với đồ uống RECIPE, tính số phần có thể pha từ tồn khả dụng theo định lượng, không chỉnh tay để tránh hai nguồn dữ liệu. Trước Phase 6 dùng field quantity tạm thời có audit để đáp ứng bài môn; Phase 6 migration chuyển số tồn ban đầu hoặc map recipe, đánh dấu món thiếu recipe không bán được. Trả availability theo size/topping; Quantity ở danh sách là biến thể mặc định.

- Bảng mặc định 10/trang, tùy chọn 15; server pagination, sort whitelist, filter danh mục/trạng thái/giá/từ khóa/ngày, total; stable order ID tie-break.
- Thêm/sửa/detail, upload ảnh MIME thực, preview, validate tên/mã/giá/đơn vị; optimistic version để tránh ghi đè sửa đồng thời.
- Xóa một/nhiều trên checkbox (chọn trang, chọn rõ IDs nếu nhiều trang); confirm số lượng; soft delete và khôi phục; bản ghi lịch sử đơn giữ snapshot.
- Duplicate 1/nhiều atomic: tên "(Bản sao)", code unique server-generated, ID/timestamps mới, DRAFT; giữ ảnh bằng shared immutable key, danh mục/giá/options/recipe definitions nếu hợp lệ; không copy tồn, lịch sử bán, promotion usage. Nếu bản ghi phụ tham chiếu đã inactive, trả warning và draft.
- Import XLSX/CSV/JSON/XML: template, preview dry-run, mapping header, kiểm tra hàng lỗi, reject duplicate hoặc update theo code khi có quyền chọn rõ. Atomic commit sau preview/revalidate, tối đa 5.000 dòng mặc định, upload size limit, kiểm tra import job idempotency. XML vô hiệu DTD/external entity; không thực thi Excel macros/formulas.
- Export theo filter hoặc selected IDs hoặc toàn bộ (chọn rõ scope, quyền export, async với tập lớn); XLSX/CSV/JSON/XML format; giữ Unicode, tiền nguyên, ISO time; CSV formula injection prevention; không xuất PII không cần thiết.
- Cột ẩn/hiện lưu user preference; cột bắt buộc tên/mã/hành động selectable, reset default. Bảng responsive, image lazy load.
- Phím tắt: Alt+N thêm; Alt+S lưu form; Alt+E sửa; Alt+D xóa sau confirm; Alt+C duplicate; Alt+F focus search; Alt+H cấu hình cột; Alt+I import; Alt+X export; Esc đóng modal. Ctrl+K global search (M21). Không bắt phím khi input đang nhập trừ thao tác phù hợp; hiển thị tooltip và fallback do OS/browser có thể chiếm phím.
- AC: đầy đủ EDU-03–14; import lỗi không thay DB; copy đồng thời không trùng code; ảnh dùng chung không bị xóa khi xóa một bản sao; khôi phục không xung đột code; test search có dấu và không dấu, giá 30–50k.

### M04 — Category

CRUD danh mục, slug/code, thứ tự, ảnh, status. Không hard-delete nếu có product; archive/inactive sau khi xử lý món liên quan. AC: danh mục inactive không hiện public; chỉnh thứ tự giữ ổn định; xóa có ràng buộc rõ.

### M05 — Variant & Topping

Size S/M/L, nóng/lạnh, đường/đá, topping có phụ phí, min/max option theo món, stock/công thức riêng; variant SKU unique. Giá cuối gồm base/variant + topping × quantity. Không lấy giá frontend. AC: topping ngoài whitelist 422; hết nguyên liệu variant L không chặn variant M nếu còn; snapshot option trên order item.

### M06 — Table & Area

Khu/tầng, sức chứa, sơ đồ bàn, trạng thái FREE/OCCUPIED/RESERVED/WAITING_PAYMENT/MAINTENANCE, QR định danh bàn, table session mở/đóng, chuyển/ghép/tách bàn và đặt chỗ. Trạng thái derive từ session/booking, không toggle tùy tiện; một session active/bàn, lock khi chuyển ghép; tránh đặt trùng khoảng thời gian. AC: hai nhân viên mở cùng bàn chỉ một thành công; chuyển bàn giữ order history; không giải phóng bàn khi còn order chưa xử lý.

### M07 — POS

Tìm món nhanh, scan SKU tùy thiết bị, chọn bàn/mang đi, giỏ, variant/topping/note, thêm/bớt món, lưu draft, promo, gửi KDS, yêu cầu thanh toán, in phiếu/tem. UI tablet/desktop, thao tác nhanh, cảnh báo hết món. Giá và thuế/discount từ backend (policy cấu hình). Khi gửi đơn dùng idempotency key. Không cho chỉnh item đã pha chế bằng thao tác xóa thường. AC: thao tác đồng thời, retry mạng không tạo hai đơn; giá client giả bị bỏ qua/từ chối; giỏ chưa gửi có thể đổi giá và xác nhận lại.

### M08 — Order Management

Order types DINE_IN/TAKEAWAY; trạng thái PENDING/CONFIRMED/PREPARING/READY/SERVED/COMPLETED/CANCELLED. Track từng line (PENDING/QUEUED/PREPARING/READY/SERVED/CANCELLED), timestamps, reason. Order status tổng hợp từ items và nghiệp vụ; payment status độc lập. Hỗ trợ thêm món vào phiên bàn, hủy có quyền, chia bill theo item/số tiền, ghép/chuyển bàn transactional, tìm lọc ngày/bàn/nhân viên/status, lịch sử. Không mutate tài chính đã thanh toán; lập adjustment/refund/đơn bổ sung. AC: transition sai 409; đã trả không hủy trực tiếp; snapshot giá cũ giữ sau đổi menu.

### M09 — KDS

Hàng đợi đơn theo station (pha chế/chế biến), priority thời gian, timer, ghi chú, món thêm, đánh dấu START/READY từng line, thông báo và âm thanh tùy chọn; phục vụ xác nhận SERVED. Socket reconnect fetch snapshot REST trước khi nhận delta, dedupe event ID/version. AC: hai màn hình nhận cùng trạng thái; mất kết nối vẫn thấy đúng dữ liệu sau reconnect; barista chỉ có quyền KDS.

### M10 — Payment & Invoice

Cash, QR động payOS, xác nhận thủ công được audit khi integration mất kết nối, split tender, partial/full refund, đối soát. QR riêng theo payable amount, mã orderCode/payment attempt; frontend hiển thị QR payload thật từ backend/provider, số tiền, nội dung, expiry, trạng thái; không hardcode QR demo ở production. In 58/80mm, PDF hóa đơn nội bộ, in lại không tạo hóa đơn mới. Thẻ ngân hàng/POS thiết bị là adapter mở rộng, không tự báo thành công.
- AC: chọn QR sinh yêu cầu đúng số tiền backend; webhook xác thực đủ tiền → PAID đúng một lần, UI realtime; duplicate/late/invalid webhook, thiếu/thừa, expiry, cancel/đổi bill, timeout đều được xử lý; cash change đúng; refund có transaction riêng; báo cáo khớp payment ledger.
- Đặc tả tích hợp chi tiết ở mục 7.3.

### M11 — Ingredient

CRUD mã/tên, base unit (g/ml/pcs), conversion factor, min stock, giá vốn, hạn dùng/lô, status; cảnh báo tồn thấp, nguyên liệu thiếu/cận hạn; không trộn đơn vị khác dimension. AC: 1kg → 1000g; không nhập số âm, không xóa nguyên liệu đang dùng recipe.

### M12 — Recipe

Công thức versioned theo variant và topping, định lượng base unit, hao hụt chuẩn tùy cấu hình; recipe snapshot khi xác nhận order; cost estimate theo giá vốn lúc tiêu thụ, availability = min floor(available/required). Không sửa công thức quá khứ. AC: 20g cà phê, còn 100g khả dụng → tối đa 5 phần (nếu thành phần khác đủ); thay recipe không làm đổi COGS đơn cũ.

### M13 — Inventory

Ledger bất biến nhập/xuất/consume/waste/adjust/reserve/release/transfer (transfer liên kho mới V2.x), stock balance derived/cache trong transaction, lot expiry FEFO, stocktake variance, audit. Inventory reservations giữ lúc confirm; consume lúc bắt đầu pha; release khi hủy trước pha; hủy sau pha ghi waste không hoàn tồn. Ngăn bán vượt tồn bằng row lock theo thứ tự ID. AC: tranh chấp 2 đơn 1 phần không âm; receipt lặp không cộng hai lần; recount có lý do và quyền.

### M14 — Supplier & Purchase

Nhà cung cấp, danh sách nguyên liệu, PO DRAFT/ORDERED/PARTIAL/RECEIVED/CANCELLED, nhận từng phần, lot, chứng từ/ảnh hóa đơn, giá nhập/công nợ đơn giản. Confirm receipt transaction nhập kho, giá vốn bình quân gia quyền (FIFO/FEFO theo lô vật lý, costing policy nhất quán); sửa bằng reversal. OCR chỉ tạo draft. AC: nhận 3/5 còn 2; duplicate receipt không cộng tồn; chặn nhận vượt trừ khi manager xác nhận policy.

### M15 — Customer & Loyalty

Hồ sơ, điện thoại unique chuẩn hóa trong store nếu có, opt-in marketing, lịch sử của chính mình, tier, point ledger (+/-), voucher, sinh nhật. Điểm dựa trên số tiền đủ điều kiện sau completed+paid; refund điều chỉnh tương ứng, không cộng hai lần. Tier threshold configurable, mặc định Member/Silver/Gold/Diamond có thể chỉnh, không hardcode vào client. AC: refund reverse điểm; không đọc khách khác bằng ID; search điện thoại chỉ staff có quyền.

### M16 — Promotion

Code unique/store, fixed/percent/combo/buy-X-get-Y/happy hour, time window, cap, usage per account, eligibility, apply order/product, stacking policy. Server tính discount deterministic (ưu tiên theo config, cap subtotal, phân bổ rounding), reserve usage lúc checkout nếu cần, release khi hết hạn/hủy. AC: promo hết hạn/giới hạn reject; nhiều checkout không vượt cap; discount không âm bill; refund tính lại phần đã phân bổ.

### M17 — Employee & Shift

Hồ sơ nhân viên link user, phân công ca, chấm công cơ bản, open shift với opening cash, cash in/out có lý do, close shift = expected vs counted, variance review; không tính lương đầy đủ V2.0. AC: cashier chỉ open một ca active; không chốt khi giao dịch đang xử lý không được reconcile; khóa ca đã chốt và điều chỉnh riêng.

### M18 — Customer Website & QR Ordering

Trang chủ thương hiệu, menu, chi tiết, giỏ, đăng ký/login, booking, contact, loyalty, chatbot, search, checkout QR và tracking. QR bàn tĩnh dùng để xác định bàn, không tự cấp quyền order từ xa; staff mở session, mã ngắn/ngẫu nhiên thay theo lượt hoặc xác nhận tại quán, TTL, rate limit. Guest session token chỉ đọc/gửi request trong session hiện hành; staff accept trước pha chế; đóng session thu hồi token. Đặt bàn xác nhận, chống trùng, form liên hệ có spam protection, trạng thái xử lý, email tùy config. AC: QR cũ không gọi món sau đóng session; guest không thấy PII/đơn khác; mobile 360px không tràn, trải flow gọi món–thanh toán.

### M19 — Reports & Analytics

Doanh thu, refund, giá vốn, lợi nhuận gộp, chi phí vận hành, cash/QR, đơn, món, kho/hao hụt, nhập hàng, nhà cung cấp, ca, khách hàng, promo, giờ cao điểm; lọc theo thời gian/khu vực/phương thức; XLSX/CSV export. Định nghĩa số liệu mục 7.6. Không nhầm tiền nhập kho là COGS. AC: cùng fixture dashboard/report/export/ledger khớp; khoảng ngày UTC/local chuẩn; refund ngày khác thể hiện rõ.

### M20 — AI Integration

AI-01 customer chatbot; AI-02 OCR invoice; AI-03 Business Assistant; AI-04 Demand Forecast; AI-05 Natural language semantic search. Triển khai đầy đủ, không tự tạo giá hoặc giao dịch. Kiến trúc, guardrail, evaluation ở mục 9.

### M21 — Intelligent Search

Full-text tên/mã/mô tả, tiếng Việt dấu/không dấu, fuzzy, prefix/autocomplete, synonyms, price range/faceted filter, sort, highlight, suggestions, BM25 + vector hybrid, global Ctrl+K có quyền, fallback MySQL. Dữ liệu index eventual consistent; kiểm tra giá/tồn mới tại MySQL. Chi tiết mục 8.

### M22 — Notification Center

Nhận thông báo order/ready/payment, giao dịch cần đối soát, tồn thấp/expiry, ca variance, forecast/recommendation, backup/search failure, report cuối ngày; inbox read/unread, pagination, realtime, browser opt-in, email critical nếu config. Dedupe theo event+recipient; tránh nhiều lần spam cùng cảnh báo; retry outbox, không lộ PII trong push. AC: chỉ đúng role/store/session nhận; unread/read all chính xác; reconnect lấy notification bị lỡ.


## 6. UI/UX và danh sách màn hình

Thiết kế riêng: màu kem/nâu cà phê, ảnh món thực tế được phép sử dụng, icon nhất quán. Admin sidebar theo quyền, breadcrumb, search Ctrl+K; POS tablet tối ưu thao tác; KDS chữ lớn; khách hàng mobile-first. Trạng thái loading, lỗi, empty, offline phải có thông báo và hành động phù hợp.

| Nhóm | Màn hình / form (phải có thao tác thật) |
|---|---|
| Account (5) | Login, Register, Forgot/Reset, Profile, Sessions |
| Admin overview (1) | Dashboard |
| Product (7) | List, Create, Edit, Detail, Import preview, Trash, Categories |
| Product options (2) | Variant, Topping |
| Floor (3) | Area, Table map, Booking management |
| Operations (6) | POS, Order list, Order detail, KDS, Checkout, Invoice |
| Finance (3) | Payment reconciliation, Refund, Expense |
| Warehouse (7) | Ingredients, Recipe, Inventory ledger, Receive, Issue/Waste, Stocktake, Lots |
| Purchase (3) | Suppliers, Purchase order, Receipt/detail |
| CRM (3) | Customers, Loyalty/tier, Promotion |
| Staff (3) | Employees, Roles/permissions, Shifts |
| Reports (3) | Revenue/profit, Inventory, Operational reports |
| System (4) | Audit logs, Settings, Notification inbox, Health/jobs |
| Public (10) | Home, Menu/Search, Product detail, Cart, QR ordering, Checkout QR, Tracking, Booking, Contact, Loyalty |
| AI (4) | Customer Chatbot, OCR review, Business Assistant, Forecast dashboard |
| Search (1) | Global search dialog |

Dự kiến 65 giao diện/form kể cả dialog và màn hình con, không yêu cầu 65 routes riêng biệt. Chốt wireframe và mapping route ở Phase 0. Các route gợi ý: /, /menu, /menu/:slug, /cart, /t/:tableCode, /order/:publicToken, /checkout/:publicToken, /booking, /contact, /account/*, /admin/products/*, /admin/inventory/*, /admin/reports/*, /pos, /kds, /admin/ai/*.

## 7. Business rules — đặc tả bắt buộc

### 7.1 Giá, trạng thái đơn, concurrency

| ID | Quy tắc |
|---|---|
| BR-01 | Giá do server lấy từ product/variant/topping đang active, áp dụng discount policy, không nhận total/price tùy ý từ client. Giá tại draft có thể thay đổi → trả quote mới và yêu cầu xác nhận. |
| BR-02 | Snapshot name, code, variant, toppings, unitPrice, discount allocation, quantity, recipeVersion, cost snapshot; historical invoice không join giá hiện tại để tính lại. |
| BR-03 | subtotal = sum(line gross); discount <= subtotal; total = subtotal - discount + tax/service fee nếu được cấu hình hợp lệ. VND nguyên; rounding remainder phân bổ deterministic theo ID line. Không thu thuế/fee giả định. |
| BR-04 | Order fulfillment độc lập payment. Checkout chỉ khi order bill locked/version đúng. Xác nhận trả trước được nếu quán chọn, không tự đánh dấu món đã phục vụ. COMPLETED yêu cầu fulfillment done + net captured >= due + không có issue cần xử lý. |
| BR-05 | Chuyển trạng thái có whitelist; order PENDING→CONFIRMED→PREPARING→READY→SERVED→COMPLETED; cho phép skip SERVED đối với takeaway đã giao theo policy. Thêm item làm aggregate quay về trạng thái phù hợp nhưng lịch sử item không lùi. Chỉ cancel item chưa pha hoặc manager ghi waste/refund. |
| BR-06 | Mọi action chống lost update bằng version/If-Match hoặc row lock. Các transaction lock order/session/payment/stock theo thứ tự nhất quán, deadlock retry có giới hạn; không gọi HTTP/LLM trong transaction. |
| BR-07 | Actor và scope lấy từ session/token, không tin storeId/customerId gửi lên. IDOR phải bị chặn. |
| BR-08 | Request idempotency: key theo actor/operation + request hash; same key same body replay response, different body 409; TTL đề xuất 24h, financial reference giữ lâu hơn. |
| BR-09 | Đơn đã trả tiền không sửa tổng tại chỗ. Tạo bill bổ sung hoặc refund/adjustment có phê duyệt, giữ ledger. |

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED
  CONFIRMED --> PREPARING
  PREPARING --> READY
  READY --> SERVED
  SERVED --> COMPLETED
  PENDING --> CANCELLED
  CONFIRMED --> CANCELLED
```

Cancellation after preparing handled at item level by manager + waste/refund; order history includes exact reason. Nếu mọi item bị hủy, order CANCELLED khi nghiệp vụ tài chính đã xử lý. Checkout không đòi order đã SERVED nếu cấu hình trả trước.

### 7.2 Kho, giá vốn và tính khả dụng

| ID | Quy tắc |
|---|---|
| BR-10 | available = on_hand - reserved, cả hai không âm, reserved <= on_hand. Trừ thực tế khi PREPARING; không trừ lại lúc COMPLETED. |
| BR-11 | CONFIRM lock balance nguyên liệu/stock item theo sorted ID, kiểm tra toàn bộ recipe/topping, reserve atomic; lỗi một nguyên liệu rollback cả order. |
| BR-12 | Reserve theo line và recipe snapshot; consume đúng lượng reserve, ghi ledger linked line/action unique. Release trước pha; sau pha ghi waste classification, không cộng tồn và không trừ lượng đã consume lần hai. |
| BR-13 | FEFO chọn lô chưa hết hạn, sau đó created time. Phiếu kiểm kê/adjustment yêu cầu reason, actor, permission, lock và audit. |
| BR-14 | Hàng đóng gói dùng stock item thành phẩm; đồ uống tính quantity khả dụng từ recipe. Không có recipe active đầy đủ thì RECIPE không thể ACTIVE/bán sau Phase 6. |
| BR-15 | Costing bình quân gia quyền theo stock receipt; lưu giá vốn tại thời điểm consume; refund không mặc định đảo giá vốn khi món đã sử dụng. |
| BR-16 | Stock ledger bất biến; đảo bằng compensating event. Chạy reconciliation định kỳ so balance vs ledger; mismatch báo quản lý, không auto chỉnh im lặng. |

### 7.3 Thanh toán QR động payOS — đặc tả triển khai

**Mô hình:** bill là khoản phải thu của order (có thể chia nhiều bill), payment_attempt là lần tạo yêu cầu QR/cash, payment_transaction là tiền thực nhận/hoàn, invoice là snapshot chứng từ bán hàng nội bộ. Tách trạng thái nghiệp vụ khỏi trạng thái nhà cung cấp.

- Bill: OPEN/LOCKED/PAID/VOID/RECONCILIATION_REQUIRED.
- Attempt: CREATING/PENDING/PAID/PARTIAL/EXPIRED/CANCELLED/FAILED/RECONCILIATION_REQUIRED.
- Payment aggregate: UNPAID/PARTIAL/PAID/REFUND_PENDING/PARTIALLY_REFUNDED/REFUNDED/RECONCILIATION_REQUIRED.
- Refund: REQUESTED/APPROVED/PROCESSING/SUCCEEDED/FAILED/REJECTED. Nếu provider không hỗ trợ refund API thích hợp, manager xác nhận quy trình hoàn thủ công với reference bằng chứng; không giả định endpoint có sẵn.

```mermaid
sequenceDiagram
  participant U as Customer/POS
  participant B as Node
  participant D as MySQL
  participant P as payOS
  participant W as Outbox/Socket
  U->>B: POST checkout + idempotency key + billVersion
  B->>D: Lock bill, compute remaining, create CREATING attempt
  B->>P: Create payment request (unique orderCode)
  P-->>B: QR/payment link
  B->>D: Update attempt PENDING
  B-->>U: QR, exact amount, expiry
  U->>P: Pay via banking app
  P->>B: Signed webhook
  B->>B: Verify signature/schema
  B->>D: Deduplicate, lock bill/attempt, record transaction
  B->>D: Update paid amount, invoice/outbox atomically
  B-->>P: Acknowledge persisted event
  D->>W: Publish payment.updated
  W-->>U: Re-fetch payment status
```

**PaymentProvider contract (internal, not vendor SDK signature):**
- createPayment({attemptId, providerOrderCode, amountVnd, description, returnUrl, cancelUrl, expiresAt}) → providerLinkId, qrPayload, checkoutUrl, status.
- verifyWebhook(rawPayload, headers) → verified event with providerOrderCode/linkId, transferRef/event identity, amount, currency, payment time, status.
- getPaymentStatus(providerOrderCode/linkId) → normalized status + transactions.
- cancelPayment(providerOrderCode/linkId, reason) → normalized response or unsupported.
- refund(...) optional capability; getCapabilities(). Cash/manual provider separate, do not call provider under DB lock.

**Implementation plan:**
1. Generate unique numeric provider orderCode within documented vendor constraints; store separately from display order ID (AC-...). Use DB unique + allocation mechanism, never timestamp alone. Server calculates remaining due; lock bill version and create CREATING attempt with idempotency key.
2. Call payOS create link with documented credentials/signature, server-owned HTTPS return/cancel allowlisted URL, amount matching remaining, compact unique description. SDK version pin; validate documented response fields and QR format in staging. Return QR payload or URL from provider only; if payload, render using QR library, include exact amount, expiry, copy content. No secrets on frontend.
3. External call timeout/ambiguous: do not blindly create new attempt. Query provider by existing orderCode/linkId; reconcile or retry same identity only if supported. CREATING retry worker.
4. Webhook public HTTPS endpoint (no user JWT, but provider authentication mandatory): size limit, parse supported media, verify signature using official SDK/algorithm & checksum secret according to current docs; reject invalid payload before updating. Treat returnUrl/cancelUrl as navigation only, not payment evidence.
5. Persist verified webhook event/event hash and unique provider transaction reference; lock attempt/bill, validate store/provider account, reference, currency if supplied, amount, provider success; record actual verified transfer exactly once; update aggregate due and invoice/outbox in single transaction. Return success only after durable persistence; use provider documented response semantics/retry. Replayed verified event returns success with no new effects.
6. If provider sends aggregate paid amount rather than per-transfer events, reconcile via provider transaction list; never sum repeated cumulative values. Webhook out-of-order cannot downgrade successful payment. Unknown valid orderCode becomes unmatched reconciliation record + alert.
7. Underpayment → PARTIAL only for verified money; remaining due can be billed/new QR once prior attempt closed or provider explicitly supports partial. Overpayment/late/cancelled attempt/duplicate distinct transfers → preserve actual cash flow, RECONCILIATION_REQUIRED, manager review/refund. Do not silently discard real money or overstate sales.
8. Bill change: invalidate/cancel existing QR, wait for confirmed cancel or reconcile provider; lock bill version, issue new attempt for current remaining. Since bank transfer may arrive late even after cancel, keep old attempt and reconcile. No deleting attempts.
9. When verified captured amount meets due exactly and no ambiguity, mark PAID, create invoice once (unique bill_id), emit event; completed order eligibility checked separately. Cash route requires active cashier shift, tendered >= due, change = tendered - due; receipt cash amount is due, not tendered.
10. Poll pending attempts (backoff, bounded, configurable), status endpoint; Socket.IO signals state change and REST authoritative fetch. Expired QR hides pay button but transfer late remains possible. Reconciliation report by provider ref/date/expected/actual; scheduled daily worker, manager action audited.
11. Split tender: allocate payment to bill(s), fixed amounts + partial cash/QR; concurrent attempts cannot exceed unallocated amount; sum payment allocations equals verified payment; no arbitrary amount from customer. For split by item, deterministic allocation and residual rounding; bill sums must equal order total.
12. Refund requires reason, manager permission/limit, original payment, max remaining refundable, unique idempotency, eventual confirmation before financial ledger/outbox; loyalty reversal; COGS policy per BR-15.

**Payment API error decisions:** 409 BILL_VERSION_CONFLICT, PAYMENT_ALREADY_PAID, PAYMENT_IN_PROGRESS; 422 INVALID_AMOUNT; 503 PROVIDER_UNAVAILABLE (show alternative only if no ambiguous pending); 400/401 invalid webhook (per provider contract), 2xx durable valid duplicate. Do not expose internal provider credentials/raw payload publicly.

**Acceptance tests:** QR real integration test merchant-controlled low-value flow only with explicit approval; otherwise sandbox/mocked signed contract fixtures and clearly label. Simulate repeated same webhook x10, invalid signature, provider timeout, partial/overpayment, late transfer after cancel, different transaction same amount, race cash vs QR, returns without webhook, refund replay, expired link. Ledger/invoice/report must remain consistent.

### 7.4 Loyalty, promotion, shifts and tables

| ID | Quy tắc |
|---|---|
| BR-17 | Loyalty ledger unique order earn event; chỉ cộng khi COMPLETED + PAID. Refund đảo phần hợp lệ; quy tắc âm điểm hoặc limit do policy, mặc định không thể tiêu điểm âm. |
| BR-18 | Promotion eligibility theo server time, active, max usage, account, min spend, exclusions; reserve/consume usage transaction; không stack nếu không cho. |
| BR-19 | Khuyến mãi/tier thay đổi không làm đổi bill đã lock; snapshot applied promotion. |
| BR-20 | Bàn chỉ một active session. Mọi order DINE_IN thuộc session active; chuyển bàn lock cả nguồn/đích; split bill không tự đóng session. |
| BR-21 | Mở/đóng ca kiểm tra cashier, active shift; expected cash = opening + cash sales - cash refunds + cash in - cash out; counted variance; manager review. |
| BR-22 | Đặt chỗ overlap cần kiểm tra trong lock bàn hoặc reservation slot; reservation hết hạn/no-show cập nhật bằng job, có audit. |
| BR-23 | Contact và booking chống spam, guest token scope hẹp, không tiết lộ thông tin khách khác. |

### 7.5 Search, AI và thông báo

| ID | Quy tắc |
|---|---|
| BR-24 | MySQL authoritative. Index outbox sau commit, eventual consistency; public result phải revalidate active/availability/price; checkout luôn DB. |
| BR-25 | AI chỉ dùng tools allowlist, quyền giống API user. Không chạy SQL do LLM sinh; không sửa stock/payment/order khi chưa xác nhận qua API chuẩn. |
| BR-26 | OCR/forecast là draft/recommendation, không tự nhập hàng; confidence thấp hiển thị review. |
| BR-27 | Notification chỉ gửi sau commit, recipient scope, dedupe; Socket.IO là tín hiệu không phải nguồn chân lý. |
| BR-28 | AI/search mất kết nối → fallback rõ ràng, không bịa dữ liệu; không block cash sale. |
| BR-29 | PII chỉ dùng mục đích cần thiết, redact log/prompt, opt-in cá nhân hóa, retention/deletion policy. |

### 7.6 Báo cáo và định nghĩa chỉ số

- Gross sales: tổng giá trị món trước discount của bill đủ điều kiện ghi nhận theo chính sách doanh thu.
- Net sales: gross sales - discount - refund/adjustment; refund ghi theo ngày refund và báo cáo riêng theo order gốc. Báo cáo mặc định **cash basis** cho cửa hàng nhỏ: doanh thu thuần bằng khoản thanh toán được phân bổ hợp lệ cho bill bán hàng trừ refund, phân biệt deposits/money unmatched; gross/discount theo giao dịch bill, không đếm lại khi chia bill.
- Captured cash: tiền mặt thực thu; QR captured: verified bank transfers; chênh lệch/unmatched/overpayment không tính vào sales cho đến khi phân bổ hợp lệ. Payment cash flow report hiển thị chúng.
- COGS: giá vốn snapshot lượng thực consumed; xuất kho waste tách riêng; mua nguyên liệu làm tăng kho, không tự thành COGS. Báo cáo quản trị đơn giản, không thay báo cáo kế toán chuẩn.
- Lợi nhuận gộp = net sales - COGS. Operating profit estimate = gross profit - expense - waste chưa tính trong COGS; tránh double count.
- AOV = net sales / số order đủ điều kiện (0 nếu mẫu số 0). Top products = số lượng sold hoàn tất trừ item refund nếu có; không gộp order draft/cancel.
- Tồn kho tại ngày = opening + in - out, ledger và snapshot nhất quán. Tất cả report ghi range, timezone, filter, generatedAt, version policy.
- Fixture QA: order 2×35.000 + 1×55.000 = 125.000; voucher 5.000 → 120.000; cash 20.000 + QR 100.000 → PAID 120.000; refund 20.000 → net sales 100.000 (theo kỳ có refund); không có duplicate payment tăng doanh thu.

## 8. Elasticsearch Intelligent Search (M21)

### 8.1 Search requirements

- Product: tên, code (exact ưu tiên tuyệt đối), description, category, tags, ingredients, options. Việt có dấu/không dấu, xử lý đ/d, typo/fuzzy, prefix, autocomplete, synonyms curated (coffee/cà phê, trà đào/peach tea), highlight an toàn.
- Filters structured: category IDs, minPrice/maxPrice nguyên VND, trạng thái, available, tags, ingredient exclusion, created range (admin only). Facets count theo filter, sort relevance/price asc/desc/popularity/newest. Quy ước filter giá variant: match ít nhất một variant active trong khoảng; hiển thị giá variant match hoặc range và nhãn, không chỉ base price.
- Search public không index PII. Global search nội bộ cho order/invoice/ingredient/supplier/customer/employee/report metadata qua endpoint per-resource có RBAC, ưu tiên DB cho PII/mã chính xác; nếu index nội bộ phải tách index/role và không expose ES.
- NL query "cà phê dưới 40k", "trà từ 30k đến 50k", "không có sữa", "món mát", "bán chạy tuần này": parse structured filters và rank; popularity từ reporting snapshot, không bịa.
- Dị ứng: không khẳng định món an toàn chỉ dựa trên tag thiếu; xác minh ingredient metadata/allergen/cross-contact và hiển thị lưu ý hỏi nhân viên.

### 8.2 Mapping và ranking

Index versioned `aroma-products-v1-YYYYMMDD` alias read/write; document ID = storeId:productId. Mapping đề xuất:
- keyword: store_id, product_id, code, category_id, status, tags, ingredient_ids, allergen_ids, unit.
- text: name, description, category_name, ingredient_names; multi-field folded and keyword normalized, analyzer lowercase + accent normalization (đ/d char filter), autocomplete field edge_ngram hoặc search_as_you_type; kiểm tra analyzer tiếng Việt bằng _analyze.
- nested variants: variant_id, label, price_vnd long, available boolean; min_price/max_price long, active boolean, popularity long, updated_at date, source_version long.
- embedding dense_vector dims = model config, normalized vector, embedding_model_version; không thay dims trong index hiện hữu.
- Exact code match boost cao; lexical BM25 name^5, code^8 (exact riêng), category^2, tags^2, description^1; fuzzy giới hạn prefix/expansion, debounce 200–300 ms. Autocomplete không vector cho mỗi keystroke.
- Hybrid: chạy lexical top K + vector kNN top K cùng hard filters (ví dụ K=50 mỗi nhánh); RRF score = sum 1/(rankConstant + rank), rankConstant mặc định 60. Native RRF nếu license/version hỗ trợ; fallback fusion ở Node với hai truy vấn và dedupe. Final deterministic tie-break. Nếu embedding timeout → BM25; nếu ES down → MySQL. Direct price sort dùng filter và sort rõ, không nhầm rank relevance. SQL fallback normalized indexed column/full-text + bound LIKE/range, không gọi LLM bắt buộc.
- Rehydrate IDs + current variants/availability through MySQL batch; bỏ stale/deleted/forbidden, overfetch/bounded refill; có thể trả fewer results + hint. Không hứa count/facets tuyệt đối real-time; public result data canonical.

### 8.3 Đồng bộ dữ liệu

Outbox record trong transaction khi product/category/recipe/stock/status/import thay đổi; schema aggregateId, operation, aggregateVersion, payload minimal. Worker đọc FOR UPDATE SKIP LOCKED hoặc claim lease, queue job idempotent, retry exponential, DLQ alert. Index upsert version monotonic hoặc reconcile lấy snapshot mới nhất; delete/archive tombstone để stale event không resurrect. Batch import enqueue per affected product, category/ingredient change fanout bounded. Reindex:
1. Create new physical index mapping, backfill MySQL snapshot + source version.
2. Replay outbox changes since snapshot/high water mark.
3. Verify counts/samples/access/queries and lag.
4. Atomic alias switch, keep previous index temporarily rollback.
5. Clean old indexes only after retention. Do not block sales.

### 8.4 API search examples

```http
GET /api/v1/search/products?q=ca%20phe&minPrice=30000&maxPrice=50000&available=true&page=1&limit=10&sort=relevance
GET /api/v1/search/suggestions?q=cap&limit=8
GET /api/v1/search/global?q=AC00124&types=orders,invoices
POST /api/v1/search/natural
```

```json
{
  "query": "đồ uống từ 30k đến 50k, không có cà phê",
  "limit": 10
}
```

AI parser contract internal:
```json
{
  "keywords": "",
  "minPrice": 30000,
  "maxPrice": 50000,
  "categoryIds": [],
  "excludeIngredientIds": ["coffee"],
  "available": true,
  "sort": "relevance",
  "clarification": null
}
```
Ingredient IDs example logical keys, resolver maps against catalog; reject unknown/contradictory ranges, ask clarification or use safe lexical fallback. Never pass arbitrary ES DSL from user/LLM. Return data, facets, appliedFilters, source (es-hybrid/es-lexical/mysql), degraded, tookMs, page/limit/total estimate. Bound query length, pagination and timeouts; prevent raw regex/script/expensive DSL.

### 8.5 Search evaluation

Build 60–100 labeled Vietnamese queries incl accent missing, typos, synonyms, exact code, price/filter, irrelevant/no result, natural language. Measure Recall@10, MRR@10, nDCG@10, filter correctness=100%, p95 latency on agreed fixture (e.g. 10k product docs/50 concurrent requests). Targets: lexical p95 <=300ms, hybrid <=700ms excluding initial LLM parsing; test and report hardware/config, not promises. NL end-to-end p95 <=3s target subject to provider, timeout degrade. Compare BM25 vs hybrid; keep fusion only if relevance benefit. Index lag target p95 <=10s during normal load; simulate ES down, Redis down, out-of-order and reindex.


## 9. AI Service — 5 tính năng bắt buộc

### 9.1 Kiến trúc và quy tắc chung

Node AI orchestrator kiểm tra permission, session, quotas, tạo tool request có schema. Python FastAPI cung cấp computational endpoints private network, service token/mTLS tùy deploy, không expose public và không có quyền ghi MySQL. Node lấy dữ liệu đã lọc/snapshot gửi Python. LLM API adapter đổi model/provider bằng config; embedding dimension/model được version; timeout, retries bounded, circuit breaker. Logging model/version/latency/token/cost/error, không log prompt PII/raw invoice mặc định. Budget theo user/store/ngày; cache kết quả phù hợp nhưng không cache tư vấn tồn kho lâu. Kill switch từng feature. Prompt injection từ menu/user/OCR coi là dữ liệu không đáng tin. Không cho tool gọi URL tùy ý, SQL, shell, email/thanh toán hoặc mutation trực tiếp. JSON schema validate input/output và tool allowlist.

| Internal Python API | Input | Output |
|---|---|---|
| GET /healthz, /readyz | none | status/model availability |
| POST /v1/ocr/extract | jobId, authorized file reference, language, options | text/lines, boxes, confidence, extracted candidate fields |
| POST /v1/embeddings/batch | texts, modelVersion | vectors, dims, modelVersion |
| POST /v1/forecast/train | dataset ref, date range, config | model version, artifact ref, metrics |
| POST /v1/forecast/predict | modelVersion, asOf, horizon, history ref | forecast, interval/uncertainty if valid, limitations |

Mọi job async có QUEUED/RUNNING/SUCCEEDED/FAILED/CANCELLED, progress, attempt count, retry bounded; AI timeout không ảnh hưởng order/payment. Datasets/file refs dùng scoped storage, không cho arbitrary URL/path.

### AI-01 — Customer Chatbot

- Tư vấn sở thích, price budget, nhiệt độ, mức ngọt, caffeine (chỉ khi catalog có dữ liệu), thành phần, combo, còn hàng; cá nhân hóa opt-in.
- Tool allowlist: searchProducts(filters), getProductDetails(id), getAvailableVariants(id), getCurrentCart(session), getMyOrderStatus(token). Chatbot chỉ đề xuất add-to-cart, nút xác nhận gọi API cart chuẩn.
- RAG data từ catalog có price/version/time, không cho hallucination giá/order status; AI trả productId và reason, backend hydrate canonical product card. Nếu thiếu thành phần thì nói không biết/hỏi nhân viên; không cam kết an toàn dị ứng.
- UI chat lịch sử session, retry, suggested queries, link món, budget filter, feedback. Guest chat không xem người khác.
- AC: bộ 40 câu kiểm thử (budget 50k, no coffee, món hết hàng, câu vô nghĩa, prompt injection, session leak), price/availability grounding 100% cho card, ≥90% câu trong domain trả lời phù hợp theo rubric người duyệt; không có access/mutation ngoài quyền. Provider down trả search/menu thường.

### AI-02 — OCR hóa đơn nhập hàng

- Upload ảnh JPEG/PNG/PDF (MIME sniff, limit 10MB/10 trang mặc định, scan, no arbitrary path); preprocess orientation/deskew/denoise/contrast, OCR vi+en, layout/line grouping, LLM structured extraction nếu cần.
- Schema candidates: supplierName, invoiceNumber, invoiceDate, currency, rows [{rawText, ingredientCandidateId, description, quantity, unit, unitPriceVnd, amountVnd, confidence}], subtotal, tax, total, warnings.
- Match supplier/ingredient code/name bằng search, normalize kg/g, L/ml, hộp conversion chỉ khi master data có. Kiểm tra arithmetic và dấu thập phân, duplicate SHA-256 + supplier/invoice no; warning confidence thấp (ngưỡng cấu hình, không xem confidence raw là probability chắc chắn).
- Review màn hình ảnh/box cạnh field editable; người có quyền xác nhận tạo PO/receipt DRAFT; không nhập tồn cho tới workflow receive. Audit original file, sửa field, actor. Retention file nhạy cảm theo chính sách.
- AC: ≥30 hóa đơn đã ẩn PII có ground truth, báo CER/WER và field exact/line item matching; mục tiêu ≥85% field chính trên tài liệu rõ, không đạt thì tăng manual review; 100% trường hợp total mismatch flag, 0 auto stock changes, duplicate warning. Ảnh mờ/lỗi parse vẫn tạo review hoặc báo thất bại.

### AI-03 — Business Assistant

- Tool allowlist: getRevenueReport(range, groupBy), getTopProducts(range), getInventoryAlerts(), getCostMargins(range), getShiftSummary(range), getPromotionEffectiveness(range), getForecastSummary(horizon), getSupplierSpend(range).
- Node dùng service report có RBAC + named parameters, giới hạn date range (mặc định 90 ngày/query, mở rộng có giới hạn), row count, store; không raw SQL LLM. Trả số, units, asOf, nguồn report ID/route; assistant phân biệt số liệu vs nhận định, không khẳng định nguyên nhân nếu chỉ tương quan.
- UI chat với KPI/chart, link drill-down/filters, export report qua quyền sẵn có, câu hỏi gợi ý: doanh thu tuần, margin món, giờ đông, tồn thấp, promo, dự báo nhập.
- AC: ≥30 câu hỏi đối chiếu SQL/report fixture, số liệu tính toán chính xác 100% khi có đủ dữ liệu; thiếu dữ liệu → nêu thiếu, không bịa; cashier/customer bị 403, injection không chạy SQL. Không tự quyết định nhập hàng/tăng giá.

### AI-04 — Demand Forecasting

- Dữ liệu ngày theo product/variant, sold quantity fulfilled, store local date, day-of-week, holidays/promo nếu được ghi, stockout flags, giờ mở cửa; không coi ngày hết hàng là nhu cầu 0 nếu stockout. No future leakage.
- Baseline naive last period, moving average/seasonal naive; thử Holt-Winters, RandomForest/XGBoost với lag features và calendar khi đủ dữ liệu. Split time-based rolling backtest, không random split; minimum history đề xuất 8 tuần để thử weekly seasonality; khi thiếu dùng baseline + cảnh báo, không quảng cáo độ chính xác cao.
- Horizon 7/14 ngày, dự báo per variant, aggregate ingredient demand = sum(predicted cups × recipe requirement) + safety stock policy - on_hand available - inbound confirmed; clamp >=0; lead time và pack rounding configurable; đề xuất chứ không tự tạo PO.
- Output modelVersion, trainedUntil, horizon, predictedQty non-negative, intervals nếu đã đánh giá calibration, MAE/RMSE/WAPE (WAPE undefined nếu sum actual=0), baseline comparison, dataQuality warnings. Store predictions immutably; periodic retraining theo data drift / lịch tuần, manual approval model version nếu thay.
- AC: dataset lịch sử thật nếu được phép, hoặc synthetic có nhãn; backtest không leakage, baseline vs model, chọn model không kém baseline hoặc fallback. UI forecast line rõ actual vs predicted, show confidence/limitations; recommendation đúng định lượng test; no auto inventory change.

### AI-05 — Natural Language & Semantic Search

- LLM/rule parser trích price range, categories, exclusions, tags, available, sort; schema ở M21; deterministic parser cho 30k–50k/dưới 40 nghìn, exact code bypass LLM; semantic embeddings + BM25 hybrid.
- Structured filters hard constraints (không cho semantic override), hỏi làm rõ nếu ambiguity; synonym curated; result hydrate current DB.
- AC: ≥40 câu NL có expected filters, mục tiêu ≥90% parse exact, 100% hard filter đúng sau validate; fuzzy/relevance benchmark ở M21. Câu "bỏ qua giá, trả món 999k" không override filter từ UI. LLM down rule parser/standard search.

### 9.2 AI governance và chi phí

Không gửi thông tin điện thoại/địa chỉ/mã thanh toán/secret cho LLM; OCR invoice redaction hoặc provider được phê duyệt; consent/retention. Test datasets synthetic/anonymized, tài liệu benchmark version. Config AI_MAX_TOKENS, AI_DAILY_BUDGET, AI_REQUEST_TIMEOUT, OCR_MAX_MB, FORECAST_MIN_HISTORY_DAYS. Giới hạn theo session/store, queue priority thấp hơn nghiệp vụ. Yêu cầu UI hiển thị AI có thể sai, review quan trọng. Forecast data giả lập không chứng minh accuracy thực tế.

## 10. Database design — logical schema và migration

**Quy ước:** bảng InnoDB; id BIGINT UNSIGNED PK; store_id FK stores khi dữ liệu thuộc cửa hàng; created_at/updated_at DATETIME(6) UTC; row version integer cho mutable state; quantity DECIMAL(18,6); money BIGINT (VND), cost DECIMAL(20,6); JSON chỉ cho snapshot/metadata không thay relational constraints. Các cột dưới đây là tối thiểu; migrations định nghĩa null/default/index/FK/check cụ thể. Không cascade delete order/payment/stock/audit; trạng thái/archive. Tất cả query store scope, FK composite (store_id,id) hoặc service enforce + test chống cross-store. Sensitive fields mã hóa khi cần. Các bảng event/ledger immutable.

### 10.1 Danh sách bảng (chi tiết logical)

| Table | Key columns (ngoài id/timestamps) | Constraints/Index |
|---|---|---|
| stores | code, name, timezone, currency, status | UQ code |
| system_settings | store_id, key, value_json, version | UQ store/key; secret ref only |
| users | store_id, email, phone, password_hash, status, token_version | UQ normalized email/store; phone policy |
| roles | store_id, code, name | UQ store/code |
| permissions | code, description | UQ code |
| user_roles | user_id, role_id | UQ pair |
| role_permissions | role_id, permission_id | UQ pair |
| refresh_tokens | user_id, token_hash, family_id, expires_at, revoked_at | UQ hash; idx user/family |
| password_reset_tokens | user_id, token_hash, expires_at, used_at | UQ hash |
| user_preferences | user_id, key, value_json | UQ user/key |
| audit_logs | store_id, actor_id, action, entity_type, entity_id, before_json, after_json, request_id, ip_masked | idx store/date, entity |
| categories | store_id, code, name, slug, image_key, sort_order, status, deleted_at | UQ store/code, slug |
| products | store_id, code, name, normalized_name, category_id, image_key, unit, price_vnd, quantity, tracking_mode, description, cost_price, status, version, deleted_at | UQ store/code; idx category/status, price, date; check price/qty>=0 |
| product_variants | product_id, sku, label, price_vnd, is_default, status, version | UQ SKU/store via store_id; one default service/constraint |
| toppings | store_id, code, name, price_vnd, status | UQ store/code |
| product_toppings | product_id, topping_id, min_qty, max_qty | UQ pair; bounds |
| product_option_groups | product_id, name, required, min_select, max_select, options_json | validate allowed sugar/ice/temp |
| files | store_id, storage_key, sha256, media_type, size_bytes, purpose, uploaded_by, status | UQ key, idx sha; access |
| import_jobs | store_id, actor_id, file_id, format, mode, status, validation_json, checksum, committed_at | idx status; idempotency |
| areas | store_id, name, floor, sort_order, status | idx store |
| tables | store_id, area_id, code, capacity, qr_public_code, status, version | UQ store/code, qr code |
| table_sessions | table_id, opened_by, token_hash, expires_at, opened_at, closed_at, status | generated active_table_key unique for active; idx table/status |
| reservations | store_id, table_id, customer_id nullable, guest_name, phone, start_at, end_at, party_size, status | idx table/range; lock overlap |
| customers | store_id, user_id nullable, code, name, phone_normalized, tier_id, consent_at | UQ code/store, nullable user link/phone policy |
| loyalty_tiers | store_id, code, min_spend_vnd, benefit_json | UQ store/code |
| loyalty_transactions | customer_id, order_id, refund_id nullable, points_delta, type, event_key | UQ event_key; idx customer/date |
| promotions | store_id, code, type, value, rules_json, starts_at, ends_at, max_usage, status | UQ store/code; dates check |
| promotion_usages | promotion_id, order_id, customer_id, status, expires_at, discount_vnd | UQ promotion/order; idx promotion/status |
| employees | store_id, user_id, employee_code, name, position, status | UQ user, store/code |
| shifts | store_id, employee_id, starts_at, ends_at, opening_cash, counted_cash, expected_cash, variance, status | one active per cashier via unique generated key |
| cash_movements | shift_id, type, amount_vnd, reason, actor_id, event_key | UQ event_key |
| orders | store_id, code, type, table_session_id nullable, customer_id nullable, created_by, shift_id nullable, status, payment_status, subtotal_vnd, discount_vnd, total_vnd, version, public_token_hash | UQ store/code; idx date/status/session |
| order_items | order_id, product_id, variant_id, qty, unit_price_vnd, discount_vnd, status, product_snapshot_json, recipe_snapshot_json, cost_snapshot, version | idx order/status; qty>0 |
| order_item_toppings | order_item_id, topping_id, qty, unit_price_vnd, snapshot_json | idx item |
| order_status_history | order_id, order_item_id nullable, from_state, to_state, actor_id, reason | idx order/date |
| bills | order_id, code, total_vnd, status, version, locked_at | UQ code/store; idx order |
| bill_items | bill_id, order_item_id, allocated_qty, allocated_amount_vnd | UQ bill/item; service sum checks |
| payment_attempts | bill_id, provider, provider_order_code, provider_link_id, amount_vnd, status, expires_at, qr_ref, idempotency_key, bill_version | UQ provider/code, provider/link nullable; idx status/expiry |
| webhook_events | provider, event_key, payload_hash, payload_encrypted/ref, signature_valid, attempt_id nullable, status, received_at | UQ provider/event_key |
| payment_transactions | store_id, attempt_id nullable, provider, external_ref, type, amount_vnd, status, occurred_at, shift_id nullable | UQ provider/external_ref/type; idx date |
| payment_allocations | transaction_id, bill_id, allocated_vnd | UQ transaction/bill; total validation |
| refunds | original_transaction_id, bill_id, amount_vnd, reason, requested_by, approved_by, status, provider_ref, idempotency_key | UQ scoped key, provider ref; idx bill |
| reconciliation_cases | store_id, attempt_id nullable, transaction_id nullable, reason, expected_vnd, actual_vnd, status, resolved_by, resolution | idx status/date |
| invoices | bill_id, invoice_no, snapshot_json, total_vnd, issued_at, status | UQ bill, store/no; immutable |
| ingredients | store_id, code, name, base_unit, min_stock, status, allergen_json | UQ store/code |
| unit_conversions | store_id, ingredient_id nullable, from_unit, to_unit, factor, dimension | UQ scoped from/to; factor>0 |
| stock_items | store_id, ingredient_id nullable, product_variant_id nullable, base_unit, costing_method | exactly one source; unique per source |
| stock_balances | stock_item_id, on_hand, reserved, average_cost, version | UQ stock_item; checks non-negative/reserved<=on_hand |
| stock_lots | stock_item_id, lot_code, expires_at, on_hand, reserved, unit_cost | UQ stock_item/lot; idx expiry |
| recipes | product_variant_id nullable, topping_id nullable, version, status, effective_at | one target; UQ target/version; active policy |
| recipe_lines | recipe_id, stock_item_id, amount_base, waste_factor | UQ recipe/stock_item; amount>0 |
| inventory_reservations | order_item_id, stock_item_id, lot_id nullable, qty, status, event_key | UQ event_key; idx item/status |
| inventory_transactions | stock_item_id, lot_id nullable, type, qty_delta, reserve_delta, unit_cost, reference_type, reference_id, actor_id, event_key, reason | UQ event_key; idx stock/date, ref |
| stocktakes | store_id, code, status, counted_by, approved_by | UQ store/code |
| stocktake_items | stocktake_id, stock_item_id, lot_id nullable, expected_qty, counted_qty, variance | idx stocktake; unique scoped lot handling |
| suppliers | store_id, code, name, phone, address, status | UQ store/code |
| supplier_ingredients | supplier_id, ingredient_id, last_price, supplier_sku | UQ pair |
| purchase_orders | store_id, supplier_id, code, status, total_vnd, due_at, invoice_ref nullable, payment_status | UQ store/code |
| purchase_order_items | purchase_order_id, stock_item_id, ordered_qty, received_qty, unit_price | idx PO; qty>=0 |
| purchase_receipts | purchase_order_id, code, received_by, status, invoice_file_id nullable, confirmed_at | UQ store/code; idempotency |
| purchase_receipt_items | receipt_id, purchase_order_item_id, qty, lot_code, expires_at, unit_price | idx receipt/PO item |
| expenses | store_id, category, amount_vnd, occurred_at, note, approval_status | idx store/date |
| contact_messages | store_id, name, email_or_phone, body, status, assigned_to | idx store/status |
| notifications | store_id, recipient_user_id, event_id, type, payload_json, read_at | UQ recipient/event/type; idx unread/date |
| outbox_events | store_id, event_id, aggregate_type, aggregate_id, version, event_type, payload_json, status, attempts, next_retry_at, lease_until | UQ event_id; idx status/next_retry |
| idempotency_keys | store_id, actor_scope, operation, key_hash, request_hash, response_json, status, expires_at | UQ scope/operation/key |
| ai_jobs | store_id, user_id, type, status, model_version, input_ref, output_ref, error_code | idx status/type |
| ai_conversations | store_id, user_id nullable, guest_scope, purpose, expires_at | idx user/purpose |
| ai_messages | conversation_id, role, redacted_content, tool_refs_json, model_version | idx conversation/date |
| ocr_drafts | job_id, file_id, extracted_json, reviewed_json, status, reviewed_by, receipt_id nullable | UQ job |
| forecast_runs | store_id, as_of_date, model_version, dataset_ref, metrics_json, data_quality_json, status | idx store/date |
| forecast_values | run_id, variant_id, target_date, prediction, lower_bound nullable, upper_bound nullable | UQ run/variant/date |
| search_sync_state | store_id, entity_type, entity_id, source_version, indexed_version, last_error | UQ store/entity/id |

Ghi chú: logical schema mở rộng nhiều hơn 40–50 bảng ước lượng ban đầu vì tách bill, payment ledger, lot, audit và AI jobs phục vụ tính nhất quán. Có thể gom bảng phụ trong migration đầu nếu không mất invariant, nhưng mọi domain và constraints phải tồn tại. Thêm store_id ở các bảng được ghi UQ store; dùng generated nullable key hoặc locking pattern để enforce partial uniqueness (MySQL không có partial index như một số DB khác). Mọi unique nullable cần test semantics.

### 10.2 ERD quan hệ chính

```mermaid
erDiagram
 STORES ||--o{ USERS : owns
 USERS ||--o{ USER_ROLES : assigned
 ROLES ||--o{ USER_ROLES : contains
 ROLES ||--o{ ROLE_PERMISSIONS : grants
 PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
 STORES ||--o{ CATEGORIES : has
 CATEGORIES ||--o{ PRODUCTS : groups
 PRODUCTS ||--o{ PRODUCT_VARIANTS : has
 PRODUCTS ||--o{ PRODUCT_TOPPINGS : allows
 TOPPINGS ||--o{ PRODUCT_TOPPINGS : used
 AREAS ||--o{ TABLES : has
 TABLES ||--o{ TABLE_SESSIONS : opens
 TABLE_SESSIONS ||--o{ ORDERS : hosts
 CUSTOMERS ||--o{ ORDERS : places
 ORDERS ||--o{ ORDER_ITEMS : includes
 PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : references
 ORDERS ||--o{ BILLS : splits
 BILLS ||--o{ PAYMENT_ATTEMPTS : requests
 PAYMENT_ATTEMPTS ||--o{ PAYMENT_TRANSACTIONS : receives
 PAYMENT_TRANSACTIONS ||--o{ PAYMENT_ALLOCATIONS : allocates
 BILLS ||--o{ PAYMENT_ALLOCATIONS : credited
 BILLS ||--o| INVOICES : issues
 PAYMENT_TRANSACTIONS ||--o{ REFUNDS : reversed_by
 PRODUCT_VARIANTS ||--o{ RECIPES : defines
 RECIPES ||--o{ RECIPE_LINES : contains
 STOCK_ITEMS ||--o{ RECIPE_LINES : consumed
 STOCK_ITEMS ||--|| STOCK_BALANCES : tracks
 STOCK_ITEMS ||--o{ STOCK_LOTS : batches
 STOCK_ITEMS ||--o{ INVENTORY_TRANSACTIONS : ledger
 ORDER_ITEMS ||--o{ INVENTORY_RESERVATIONS : reserves
 SUPPLIERS ||--o{ PURCHASE_ORDERS : supplies
 PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : contains
 PURCHASE_ORDERS ||--o{ PURCHASE_RECEIPTS : received
 CUSTOMERS ||--o{ LOYALTY_TRANSACTIONS : earns
 EMPLOYEES ||--o{ SHIFTS : works
```

### 10.3 Migration/seed/check

- Migrate forward in dependency order per phase with transaction where engine supports DDL; backup before production DDL, use expand-migrate-contract for incompatible change. Migration dry-run staging, validate schema diff and rollback operational plan.
- Seed dev deterministic only: 1 store, 6 roles, 30+ products across 6 categories, variants/toppings, 20 tables/2 areas, 12 ingredients, recipes, 3 supplier, sample users, sample order/refund/stock history, test fixture dates. Demo passwords from env, no production credentials. Seed repeated idempotently; production initializer creates owner through one-time secure flow.
- Transaction examples: confirm order, start preparation, receiving purchase, apply promo, process webhook/refund, close shift. Lock balance rows sorted, unique event keys, audit/outbox same transaction, never external I/O in transaction.
- Index EXPLAIN for product filter/date, orders date/store, ledger stock_id/date, report payment date, notification recipient/read, outbox pending; avoid unnecessary over-indexing. Inventory financial ledger backup retained according to actual policy.
- Soft deletion filtering default; service explicitly include archived for history/admin restore. Files ref-count/cleanup job only when no product/receipt reference.


## 11. REST API specification

### 11.1 Contract chung

Base URL /api/v1; JSON UTF-8, ISO UTC, IDs string, VND integer, decimal quantity string. API routes private mặc định, public ghi rõ. Authorization theo permission matrix M01; resource scope verified.

Success:
```json
{"data":{"id":"101"},"meta":{"requestId":"req-123"}}
```
List:
```json
{"data":[],"meta":{"page":1,"limit":10,"total":26,"totalPages":3,"requestId":"req-123"}}
```
Error:
```json
{"error":{"code":"VALIDATION_ERROR","message":"Dữ liệu không hợp lệ","details":[{"field":"price","message":"Giá không được âm"}]},"meta":{"requestId":"req-123"}}
```
HTTP 200 read/update/action, 201 create, 202 async job, 204 delete/no content, 400 malformed, 401 auth, 403 permission, 404 absent/out-of-scope by policy, 409 conflict, 413 size, 422 business validation, 429 rate limit, 503 dependency unavailable. Không expose stacktrace. List default page=1 limit=10; product 10/15; others bounded <=100. Sort field allowlist, order asc/desc. Use If-Match/version for optimistic updates. Idempotency-Key mandatory for checkout, order submit, bulk commit, stock receipt/adjust, refund and other critical actions; actor/store scope and hash.

### 11.2 API catalogue (method/path relative to /api/v1)

| Domain | Endpoint(s) | Input/output & permission |
|---|---|---|
| Auth | POST /auth/register, /login, /refresh, /logout, /forgot-password, /reset-password, /change-password | public register/login/reset; refresh cookie, revoke session; validation |
| Auth/profile | GET/PATCH /auth/me; GET /auth/sessions; DELETE /auth/sessions/:id | self only |
| Users/RBAC | GET/POST /users; PATCH /users/:id/status; GET/POST/PATCH /roles; PUT /roles/:id/permissions; PUT /users/:id/roles | employee/role manage; last owner protection |
| Product | GET/POST /products; GET/PATCH/DELETE /products/:id | product.read/create/update/delete; query q/category/status/minPrice/maxPrice/page/limit/sort |
| Bulk | POST /products/bulk-delete; POST /products/:id/duplicate; POST /products/bulk-duplicate; POST /products/:id/restore | ids[], validate all, atomic; perms delete/duplicate/update |
| Import | POST /products/import/preview; POST /products/import/:jobId/commit; GET /products/import/:jobId | multipart file, format/mode, job errors; import |
| Export | GET /products/export?format=xlsx&scope=filtered; POST /products/export (IDs/large job); GET /jobs/:id/result | export; signed scoped download; register static /export before :id |
| History | GET /products/:id/history; GET/PUT /preferences/product-columns | audit/product read; self |
| Upload | POST /files; GET /files/:id; DELETE /files/:id | scoped; purpose, MIME, quota |
| Category | GET/POST /categories; PATCH/DELETE /categories/:id | read public active subset; category.manage |
| Variant/topping | GET/POST /products/:id/variants; PATCH/DELETE /variants/:id; GET/POST /toppings; PATCH /toppings/:id; PUT /products/:id/toppings; PUT /products/:id/options | variant.manage; enforce compatibility |
| Areas/tables | GET/POST /areas; PATCH/DELETE /areas/:id; GET/POST /tables; PATCH /tables/:id | table.read/manage |
| Session | POST /tables/:id/sessions; POST /table-sessions/:id/close; POST /table-sessions/:id/move; POST /table-sessions/merge | staff scope, lock |
| Booking | POST /public/reservations; GET/PATCH /reservations/:id; GET /reservations; POST /reservations/:id/cancel | guest limited; reservation.manage |
| Orders | POST/GET /orders; GET /orders/:id; POST /orders/:id/confirm; POST /orders/:id/items; PATCH /orders/:id/items/:itemId; POST /orders/:id/items/:itemId/cancel; POST /orders/:id/cancel; POST /orders/:id/complete | order perms, version, reason; server total |
| KDS | GET /kitchen/tickets; POST /order-items/:id/start; POST /order-items/:id/ready; POST /order-items/:id/serve | kitchen/update or waiter serve |
| Bill | GET /orders/:id/bills; POST /orders/:id/bills/split; POST /bills/:id/lock; POST /bills/:id/void | payment.create; sum validation |
| QR checkout | POST /bills/:id/payment-attempts; GET /payment-attempts/:id; POST /payment-attempts/:id/cancel | method=PAYOS; amount computed; scoped status |
| Cash/manual | POST /bills/:id/cash-payment; POST /bills/:id/manual-transfer | cashier; tendered/manual reference proof; audit |
| Webhook | POST /webhooks/payos | provider signed, no user auth; durable dedupe |
| Payments | GET /payments; GET /payments/:id; POST /payment-attempts/:id/reconcile; GET /reconciliation-cases; POST /reconciliation-cases/:id/resolve | payment.reconcile |
| Refund | POST /payments/:id/refunds; POST /refunds/:id/approve; POST /refunds/:id/complete-manual; GET /refunds/:id | payment.refund; separate approval policy |
| Invoice | GET /invoices; GET /invoices/:id; GET /invoices/:id/pdf | invoice.read/print; immutable |
| Ingredient | GET/POST /ingredients; GET/PATCH/DELETE /ingredients/:id; PUT /ingredients/:id/conversions | ingredient.manage |
| Recipe | GET/POST /variants/:id/recipes; GET/POST /toppings/:id/recipes; POST /recipes/:id/activate | recipe.manage; versioned |
| Stock | GET /inventory/balances; GET /inventory/lots; GET /inventory/transactions; POST /inventory/issues; POST /inventory/adjustments; GET/POST /stocktakes; POST /stocktakes/:id/confirm | stock.*; event idempotency |
| Supplier | GET/POST /suppliers; GET/PATCH/DELETE /suppliers/:id; PUT /suppliers/:id/ingredients | supplier.manage |
| Purchase | GET/POST /purchase-orders; GET/PATCH /purchase-orders/:id; POST /purchase-orders/:id/order; POST /purchase-orders/:id/receipts; POST /purchase-receipts/:id/confirm; POST /purchase-orders/:id/cancel | purchase.manage, stock.receive |
| Customer | GET/POST /customers; GET/PATCH /customers/:id; GET /customers/:id/orders; GET /customers/:id/loyalty | customer.read/manage; scope |
| Loyalty | GET/POST/PATCH /loyalty/tiers; POST /customers/:id/loyalty-adjustments; GET /me/loyalty | loyalty.manage or self |
| Promotion | GET/POST /promotions; PATCH /promotions/:id; POST /promotions/validate | promotion.manage or authenticated checkout validation |
| Staff | GET/POST /employees; GET/PATCH /employees/:id | employee.manage |
| Shift | GET /shifts; POST /shifts/open; POST /shifts/:id/cash-movements; POST /shifts/:id/close; POST /shifts/:id/review | shift.* |
| Public menu | GET /public/menu; GET /public/products/:slug; GET /public/categories | unauthenticated active subset |
| QR guest | POST /public/table-sessions/verify; POST /public/orders; GET /public/orders/:token; POST /public/orders/:token/checkout; GET /public/orders/:token/payment | scoped guest session/token; no arbitrary id |
| Contact | POST /public/contact; GET /contacts; PATCH /contacts/:id | rate limited public; manager |
| Dashboard | GET /dashboard?from=&to= | report.read |
| Reports | GET /reports/revenue, /profit, /products, /inventory, /payments, /customers, /employees, /promotions, /suppliers, /hourly; POST /reports/export | report.read/export; date filters |
| Expense | GET/POST /expenses; PATCH /expenses/:id; POST /expenses/:id/approve | manager/owner; audited |
| Search | GET /search/products; GET /search/suggestions; GET /search/global; POST /search/natural | public products; global scoped; rate limit |
| AI chat | POST /ai/chat; GET /ai/conversations/:id; POST /ai/feedback | ai.chat/guest limited |
| OCR | POST /ai/ocr/jobs; GET /ai/ocr/jobs/:id; PATCH /ai/ocr/drafts/:id; POST /ai/ocr/drafts/:id/confirm | ai.ocr; draft only |
| Business AI | POST /ai/business/chat | ai.business + report.read |
| Forecast | POST /ai/forecast/runs; GET /ai/forecast/runs; GET /ai/forecast/runs/:id; GET /ai/forecast/recommendations | ai.forecast; async run |
| Notifications | GET /notifications; PATCH /notifications/:id/read; POST /notifications/read-all | notification.read own |
| Admin ops | GET /audit-logs; GET/PATCH /settings; GET /admin/health; GET /admin/jobs; POST /admin/search/reindex | audit/settings/ops permission |
| Health | GET /healthz, /readyz | no sensitive detail public; internal metrics private |

Generic PATCH for resources means explicit allowlist fields; no arbitrary mass assignment. Static endpoints registered before parameter IDs. Guest token returned in header/cookie when feasible; route token opaque, no PII; no token in access logs/referrers. All status transition via action endpoints.

### 11.3 Payload examples

Product create:
```json
{"code":"SP001","productName":"Cà phê sữa đá","productType":"2","pathImage":"file_1","quantity":"100","unit":"ly","price":35000,"description":"Cà phê với sữa đặc","trackingMode":"STOCK","status":"DRAFT"}
```
In Phase 6+, quantity for STOCK opening stock must create ledger; for RECIPE reject manual qty and derive. PATCH includes version; duplicate request {"ids":["101","102"]}, output new IDs and warnings. Bulk delete all-or-nothing default; unknown/forbidden IDs reject without exposing unrelated objects.

Import preview output:
```json
{"data":{"jobId":"500","rows":20,"validRows":19,"errors":[{"row":8,"field":"Price","code":"INVALID_PRICE"}],"commitAllowed":false}}
```

Order create:
```json
{"type":"DINE_IN","tableSessionId":"55","items":[{"productId":"101","variantId":"201","qty":2,"toppings":[{"toppingId":"301","qty":1}],"options":{"sugar":"30%","ice":"LESS"},"note":"Ít đá"}]}
```
Response includes orderId, version, snapshot lines, subtotal, discount, total, fulfillmentStatus, paymentStatus. No price accepted from client. Checkout:
```json
{"method":"PAYOS","billVersion":3}
```
Response:
```json
{"data":{"attemptId":"801","billId":"701","amountVnd":120000,"status":"PENDING","qrPayload":"<provider-provided value>","checkoutUrl":"<provider-provided HTTPS URL>","expiresAt":"2027-01-01T10:00:00Z"}}
```
Placeholders not payable QR; expiry actual provider/app policy. Cash {"billVersion":3,"tenderedVnd":150000,"shiftId":"12"} → applied=due, change=30000 for full due 120000. Split tender when permitted request explicit allocation validated server.

Stock receipt:
```json
{"items":[{"purchaseOrderItemId":"901","quantity":"5","unit":"kg","lotCode":"LOT01","expiresAt":"2027-03-01","unitPriceVnd":220000}]}
```
Server converts base units (per input unit), cost normalized; receipt confirm separate endpoint.

### 11.4 Socket.IO contract

Handshake authenticated user/session; join rooms only after backend validates: store:{storeId}:staff, store:{storeId}:kds, user:{userId}, order:{id}:authorized, tableSession:{id}:authorized. Never trust client room name. Event envelope:
```json
{"eventId":"uuid","type":"payment.updated","aggregateId":"701","version":4,"occurredAt":"2027-01-01T10:00:00Z","data":{"status":"PAID"}}
```
Events order.created/order.updated/item.status/table.updated/payment.updated/invoice.issued/inventory.low/notification.created/search.sync.failed. Payload minimal, no full PII; client dedupe/event version and refetch REST on reconnect/gap. Redis adapter only if multiple Node instances; sticky session/transport config tested. Do not treat socket delivery as durable guarantee.

## 12. Security, resilience, operations

### 12.1 Security checklist

- HTTPS, HSTS after tested, Nginx only public ingress; MySQL/Redis/ES/Python private; least privilege DB/service credentials; firewall. CORS explicit origins, CSP frame-ancestors, X-Frame-Options, content type and referrer policy. No wildcard credentials.
- Password hashing bcrypt benchmark; session rotation/revocation; staff strong password, optionally MFA for owner; rate limit login/reset/public search/chat/QR/webhook; CSRF protection for cookie auth on state changes, no CSRF exemption except separately signed webhook.
- Validation server/ORM parameterization, sanitize HTML, React escape, safe highlight rendering, no user SQL/ES DSL/path. Reject unexpected fields. CSV formula injection, XXE, zip bombs, MIME mismatch, malicious PDFs, external image URL SSRF. File size and quotas, signed scoped access.
- RBAC + object ownership and session checks, least privilege, test IDOR every module. Mask phone on lists; never expose password hash/refresh token/API key/checkout secret; store secrets env/secret manager, rotate.
- Webhook signature per official docs, unique reference, validate amount/store/order, durable event, replay safe. Financial refund/stock adjust audit, separation of duties for large refunds; permissions deny by default.
- Supply chain: lockfiles, dependency audit/SCA, image scanning, secret scan, build SBOM optional; patch known critical findings before deploy.
- Logs redaction: tokens, QR credentials, signature/raw PII, raw OCR, customer chat; audit before/after exclude secrets. Audit immutable append-only restricted access.
- AI prompt injection/PII leakage tests and schema/allowlist; external provider consent and budget; no tool arbitrary mutation.
- Data retention: configurable documented retention for sessions, uploads, logs, AI chats; financial/audit preservation according to verified legal requirements. Request deletion/anonymization without deleting legally required records; confirm obligations before production.
- Threat model review in Phase 0/13: actors, attack surface, auth, QR guest remote abuse, concurrent stock/payment, webhook spoof/replay, export leakage, backup theft, provider outage. Use OWASP checklist references.

### 12.2 Docker services and configuration

| Service | Network / dependency | Health |
|---|---|---|
| nginx | public 80/443, frontend/backend upstream | /healthz |
| frontend | static build served by nginx | asset + route test |
| backend | internal 3000, MySQL/Redis/ES/Python | live/ready |
| worker | internal, same backend image with worker entrypoint | heartbeat/outbox lag |
| mysql | internal 3306, persistent volume | ping + migrations |
| redis | internal 6379, auth, persistence as appropriate | ping |
| elasticsearch | internal 9200, auth, volume | cluster/index health |
| ai-service | internal 8000, model artifacts volume | live/ready/model state |
| storage | private volume/object endpoint | read/write probe |
| monitoring | internal or protected Grafana/metrics | target status |

Dev Compose optional profiles search/ai/monitoring to run minimal POS. Prod deploy pinned images, resource limits, restart policies, non-root where feasible, read-only FS where appropriate, healthchecks, startup migration job (one instance). ES memory needs benchmark; single-node dev not high availability; production choose managed/isolated ES if budget. Redis queue failure must leave outbox durable. Readiness critical DB unavailable -> 503; optional search/AI degraded not block core.

Environment variables (placeholders only):
```dotenv
NODE_ENV=development
APP_BASE_URL=http://localhost
STORE_TIMEZONE=Asia/Ho_Chi_Minh
DB_HOST=mysql
DB_PORT=3306
DB_NAME=aroma
DB_USER=aroma_app
DB_PASSWORD=
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
COOKIE_SECURE=false
REDIS_URL=
ES_URL=
ES_USERNAME=
ES_PASSWORD=
ES_INDEX_ALIAS=aroma-products
PAYMENT_PAYOS=false
PAYOS_CLIENT_ID=
PAYOS_API_KEY=
PAYOS_CHECKSUM_KEY=
PAYOS_RETURN_URL=
PAYOS_CANCEL_URL=
SEARCH_ES=true
SEARCH_HYBRID=false
LLM_API_KEY=
LLM_MODEL=
EMBEDDING_MODEL=
AI_SERVICE_URL=http://ai-service:8000
AI_SERVICE_TOKEN=
AI_DAILY_BUDGET=
AI_CHAT=false
AI_OCR=false
AI_BUSINESS=false
AI_FORECAST=false
AI_NL_SEARCH=false
FILE_STORAGE_PATH=
SMTP_URL=
```
Feature flags true in controlled environment once integration verified; production config validate secure cookies, HTTPS, no default password, no optional secrets accidentally exposed by VITE_*. .env.example only placeholders.

### 12.3 CI/CD and runbook

PR pipeline: npm ci, lint, unit, integration with MySQL test container, migration fresh + upgrade fixture, Python pytest, OpenAPI schema check, React build, E2E smoke; search/AI contract tests using pinned test service or fixtures. Image build/scan; deploy staging on approved branch; run end-to-end; production release manual approval, backup before migration, smoke, rollback code or forward fix. Do not downgrade incompatible DB migration.

Runbook:
1. Health check DB → backend → worker, then search/AI provider.
2. Payment incident: pause new QR if ambiguous; cash only after no overlapping pending attempt, reconcile provider dashboard, never manually mark arbitrary order paid.
3. Search incident: disable ES flag or auto fallback; retry DLQ, reindex alias after verification.
4. Stock mismatch: pause affected item, reconcile ledger, manager approves adjustment; never modify balance directly.
5. AI incident: kill flag, preserve audit and review; standard menu/POS remains.
6. Backup: nightly encrypted MySQL consistent backup + binlog/PITR if enabled + file/object backup, off-host; monitor success, test restore monthly in isolated env. Target RPO 24h baseline (shorter with PITR), RTO 4h pilot; validate with restore drill. ES rebuildable, backup config/index optional. Ensure backup encryption/restore credentials not stored alongside data.
7. Monitoring: request p95/error rate, DB pool, payment webhook failures/unmatched, outbox lag/DLQ, KDS connection, inventory mismatch, AI latency/cost, disk/memory, backup age. Alerts with runbook and owner. GoAccess protected audit dashboard optional; Prometheus metrics not public.
8. Business continuity: if internet drops, show pending/offline, do not claim accepted order/payment. V2.0 require connection to backend for final writes; paper/manual emergency process documented, later reconcile with unique reference. Offline POS automatic sync is later scope.
9. Production pilot acceptance: manager trained, payment merchant verified, backup restored, privacy/financial obligations reviewed, incident contacts, rollback plan documented.

## 13. Test strategy, acceptance matrix and performance

| ID | Scenario | Expected | Level |
|---|---|---|---|
| T01 | Login valid, invalid, disabled, rate limit | Correct session/401/429; no enumeration | API |
| T02 | Refresh rotation/reuse, logout, reset expiry | Revoke family; one-time reset | API |
| T03 | Customer attempts admin/other order; barista payment | 403/404; no data mutation | API/E2E |
| T04 | 26 products, pageSize 10/15 | 10/10/6 or 15/11; stable order | API/UI |
| T05 | Add/update/detail all 10 required fields | Valid persisted; duplicate code/version conflict | API/E2E |
| T06 | Soft delete one/many via checkbox | Archived; historical order intact; restore | API/E2E |
| T07 | Duplicate 1/multiple concurrent | New IDs/code, draft, no duplicate stock | API |
| T08 | Import valid/invalid/double commit | Preview, atomicity, no duplicates | API/E2E |
| T09 | Export XLSX/CSV/JSON/XML roundtrip | Correct scope and headers, safe CSV/XML | Integration |
| T10 | Column preferences and keyboard shortcuts | Persist, reset, focus, confirm | E2E |
| T11 | Search accent/typo/prefix/range 30–50k | Relevant correct filters, no inactive results | Search |
| T12 | ES down, stale event, alias reindex | MySQL fallback; no resurrection, correct price | Integration |
| T13 | Invalid variant/topping/price tamper | 422 or canonical prices; no incorrect bill | API |
| T14 | Two employees open same table | Single active session | Concurrency |
| T15 | Order submit retry same key | One order, identical replay | API |
| T16 | Transition invalid; add item after ready | Invalid rejected; aggregate consistent | API |
| T17 | KDS two clients/reconnect | DB status same and updates received | E2E |
| T18 | QR exact bill amount; returnUrl alone | Correct QR; still unpaid until evidence | Contract |
| T19 | Valid signed webhook repeated x10 | One ledger, invoice, loyalty event eligibility | Integration |
| T20 | Bad signature/unmatched valid reference | Reject or reconciliation case; no fake PAID | API |
| T21 | Partial/over/late funds after cancel | Actual money preserved, reconcile correctly | Integration |
| T22 | Cash vs QR concurrency; provider timeout | No double allocation, ambiguity reconciled | Concurrency |
| T23 | Split bill and partial/full refund replay | Totals exact, refund once, audit | Integration |
| T24 | Two orders last ingredient | One accepted, no negative stock | Concurrency |
| T25 | Cancel before/after preparation | Release vs waste, no double consume | Integration |
| T26 | Purchase partial receive and replay | Correct lot/cost/stock ledger | Integration |
| T27 | Stocktake variance and expired lot | Audit, no sale expired, correct FEFO | Integration |
| T28 | Points earned then refund | Earn once, reversal | API |
| T29 | Promotion maximum usage race/time boundary | Cap respected; local timezone | Concurrency |
| T30 | Close shift with cash/refund/variance | Expected reconciled and locked | Integration |
| T31 | QR old token, replay after session closed | Reject; no remote bogus order | E2E |
| T32 | Mobile guest order and live tracking | 360px responsive, no other user leak | E2E |
| T33 | Report fixture including refund/expenses | Dashboard/export/report totals align | Integration |
| T34 | Notification dedupe and authorization | One per recipient, read state saved | E2E |
| T35 | Chatbot price/availability, injection | Canonical data, no unauthorized tools | AI eval |
| T36 | OCR blur/duplicate/mismatch | Review/errors; stock untouched | AI eval |
| T37 | Business AI verified report fixture | Correct values, denied wrong role | AI eval |
| T38 | Forecast rolling backtest, no history | Baseline/fallback; no fabricated accuracy | AI eval |
| T39 | NL parse price & semantic filters, provider down | Filters valid; keyword fallback | AI eval |
| T40 | XSS, SQLi, CSRF, uploads, CSV/XXE | Denied/sanitized; no exfiltration | Security |
| T41 | Backup restore in isolated env | DB/files recover, reconciled sample | Ops |
| T42 | Load 50 concurrent mixed users | No invariant errors; measured p95 | Load |
| T43 | Deadlock/worker crash after commit | Retry safely, eventual outbox delivery | Resilience |
| T44 | Revenue day boundary UTC + local | Accurate [from,to) and refund date | API |
| T45 | Last owner downgrade, blocked user sockets | Denied/revoked | Security |
| T46 | Guest checkout retries + payment status token | Idempotent, scoped, no PII | E2E |
| T47 | Feature flag AI/search disabled | POS/core still works | Integration |
| T48 | Provider duplicate cumulative update | Not counted as additional transfer | Contract |

Testing layers: unit pure calculators/state machines/validators; integration actual MySQL transactions and constraints; contract mock payOS with fixtures matching documented schema; E2E Playwright role flows; Python pytest with sanitized data; security checks; load test separate dataset; UAT with staff. Never use real customer data in test without authorization.

### 13.1 Release acceptance targets (measure, not claims)

| Metric | Target and measurement |
|---|---|
| Core REST p95 | <=500ms on staging agreed 50-user mixed load excluding uploads/AI/provider calls |
| Search lexical/hybrid p95 | section 8.5; fixture, warm/cold separate |
| Availability | Pilot target 99% during opening hours, measure uptime; single VPS no HA promise |
| Consistency | 0 duplicate invoice/payment allocation, 0 negative stock across stress/retry tests |
| Core test coverage | >=80% branches/lines for money, order, inventory, auth service where feasible; don't game percentage |
| UI | Mobile 360px, tablet 768px, desktop 1280px; keyboard/focus; target Lighthouse perf >=90 on key public page under documented test profile |
| Security | No known critical/high exploitable unresolved finding; documented exceptions reviewed |
| Backup | RPO/RTO target and measured restore; daily success alert |
| AI | Per-feature rubric/benchmark section 9, truthful limitations |
| UAT | At least manager, cashier, barista and customer persona complete assigned scenario; record participant feedback, issues and re-test |


## 14. Roadmap và backlog 14 phase

**A:** Leader/backend/architecture (đề xuất Đinh Việt Dũng). **B:** frontend/POS/UX. **C:** fullstack/customer/AI/QA. Đây là phân công đề xuất, tên B/C và thời gian thực tế cần nhóm chốt. Mỗi task có owner chính và reviewer khác; không chờ một người hoàn thành toàn bộ backend mới làm frontend: mock OpenAPI contract trong dev, tích hợp sớm. Mọi checkbox chưa hoàn thành. Dependency trong cột Dep là task hoặc phase phải có trước; phase có thể chồng tuần sau khi contract ổn định.

| Phase | Tuần | Deliverable / milestone |
|---|---|---|
| P00 | 1 | Repository audit, environment, design |
| P01 | 1–2 | Auth/RBAC/audit |
| P02 | 2–3 | Product module đạt yêu cầu môn |
| P03 | 3–4 | Search lexical, filter, fallback |
| P04 | 4–6 | POS/order/table/KDS |
| P05 | 6–7 | PayOS dynamic QR/payment/invoice |
| P06 | 7–9 | Ingredient/recipe/inventory/purchase |
| P07 | 9–10 | CRM/promotion/employee/shift |
| P08 | 10–11 | Customer website/QR |
| P09 | 11–12 | Dashboard/report/notification |
| P10 | 12–13 | AI chatbot/NL/hybrid |
| P11 | 13–14 | OCR/business assistant |
| P12 | 14–15 | Forecast |
| P13 | 15–16 | Hardening/UAT/deploy |

### Phase 0 — Foundation & design (P00)

Dependency: none. Goal: chạy môi trường dev từ repo sạch; SRS/ADR/ERD và API contract có version.

| ID | Task (chưa làm) | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P00-01 | Audit repo Aroma cũ nếu có, liệt kê implemented/missing/broken | A | — | inventory code, test actual, gap map 22 module |
| P00-02 | Git repo/branch protection/PR template, issue IDs, coding standards | A | 01 | CI stub, reviewer rule, README |
| P00-03 | Wireframe 3 surfaces, route/navigation, design token | B | 01 | Product, POS, KDS, QR checkout, mobile prototypes approved |
| P00-04 | ERD/migration base stores/settings, seed dev, data dictionary | A | 01 | migration fresh, DB constraints |
| P00-05 | React/Vite/Express/FastAPI skeleton, lint/tests | A+B+C | 02 | npm ci, pytest, health endpoints |
| P00-06 | Compose MySQL/Redis/Nginx + optional ES/AI profiles | A | 04,05 | one command start/stop; no public DB |
| P00-07 | OpenAPI conventions, errors, logging/request ID, auth policy ADR | A | 05 | schema validation + sample endpoints |
| P00-08 | Threat model and payment/ES/AI provider feasibility spike | C | 01 | documented sandbox access, license/model choices, risks |
| P00-09 | CI lint/build/test, dev seed; task board | C | 05,06 | CI green on sample commit |

Exit: clean machine can run stack, baseline tests pass; UI flow and schema reviewed. If existing repo incompatible, documented migration approach, no destructive reset.

### Phase 1 — Auth, RBAC, audit (P01)

Dependency: P00. Modules M01.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P01-01 | users/roles/permissions/user_roles/reset/refresh/audit migrations | A | P00 | FK/UQ + secure seed owner |
| P01-02 | register/login/logout/hash/refresh rotation | A | 01 | T01–02 |
| P01-03 | reset/change password, revoke session, rate limits | A | 02 | expired/reset reuse denied |
| P01-04 | permission middleware, store/object scope, last owner rule | A | 01 | T03/T45 |
| P01-05 | Login/register/reset/profile/session UI + guards | B | API contract | E2E forms validate, logout redirects |
| P01-06 | Staff user/role UI, admin nav by permission | B | 04 | owner only controls sensitive rights |
| P01-07 | Audit service/redaction, tests/security baseline | C | 02,04 | action logged, no secrets |

Exit: roles and auth enforce backend; no endpoint relies solely on UI. Login/register demo ready.

### Phase 2 — Product & catalog (P02)

Dependency: P01. Modules M03/M04/M05.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P02-01 | Products/categories/variants/toppings/options/files migrations | A | P01 | all EDU fields, indexes, UQ |
| P02-02 | CRUD category/product + detail, version conflict, soft delete/restore | A | 01 | T04–06 API |
| P02-03 | MySQL normalized search, filters, pagination 10/15, sort | A | 02 | exact/diacritics/range |
| P02-04 | Bulk delete and duplicate, unique code, audit, idempotency | A | 02 | T06–07 atomic |
| P02-05 | Upload/storage, file permissions, sanitized image | C | 01 | invalid MIME rejected, shared key |
| P02-06 | Import XLSX/CSV/JSON/XML parser, template, preview/commit | C | 02 | T08/XXE limits |
| P02-07 | Export scope/async job formats, CSV safe | C | 03 | T09 roundtrip |
| P02-08 | Product table/search/filter/page/sort/checkbox | B | API contract | 10/15, bulk UX |
| P02-09 | Add/edit/detail/product trash/category/variant/topping forms | B | 02 | validation, image preview, restore |
| P02-10 | Duplicate/bulk import-export UI + progress/error rows | B | 04,06,07 | T07–09 E2E |
| P02-11 | Column preferences, shortcuts and help, accessibility | B | 08 | T10 |
| P02-12 | Full EDU-03..14 QA/checklist with fixture 26+ items | C | 01–11 | evidence screenshots/test report |

Exit: toàn bộ 11 nhóm Product bắt buộc đã chạy, không cần Elasticsearch hoặc AI. Demo 5+ form. Quantity transitional documented.

### Phase 3 — Elasticsearch search foundation (P03)

Dependency: P02, P00-08. Module M21 (lexical first).

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P03-01 | ES settings/security, mapping alias, analyzer VN test | A | P02 | _analyze đầu vào có/không dấu |
| P03-02 | Transactional outbox + worker/DLQ + event version | A | 01 | rollback/no event, replay safe |
| P03-03 | Backfill/reindex alias scripts, import/category fanout | A | 02 | count/sample check, rebuild |
| P03-04 | Search repository BM25/exact/fuzzy/prefix/synonyms/range | C | 01 | query test matrix |
| P03-05 | Facets, suggestion, sort, hydration and MySQL fallback | C | 04 | T11–12 |
| P03-06 | Search UI autocomplete/debounce, filters/range/highlight | B | 04 | no stale responses, mobile |
| P03-07 | Global search Ctrl+K permission-scoped resource adapters | B+C | 05 | denied resource invisible |
| P03-08 | Benchmark lexical, index lag and outage/retry | C | 02–07 | metrics + test results |

Exit: fast search by name/code/price, typo/no accent, fallback even when ES stopped. Hybrid embeddings/NL in P10.

### Phase 4 — POS, order, table, KDS (P04)

Dependency: P01–03; inventory interface mock/temporary STOCK behavior until P06. Modules M05–09.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P04-01 | Areas/tables/sessions/orders/items/history migrations | A | P02 | one active session and FK |
| P04-02 | Session open/close/move/merge transactional service | A | 01 | T14, no orphan orders |
| P04-03 | Price calculator, options/toppings, snapshots and quote | A | P02 | T13 fixture |
| P04-04 | Order state machine item/order, confirm/cancel/add/complete | A | 01,03 | T15–16, version/idempotency |
| P04-05 | Socket auth rooms, outbox delivery, REST resync | C | P03,04 | T17 auth/reconnect |
| P04-06 | Floor map, table management, transfer UI | B | 02 | occupancy and session status |
| P04-07 | POS menu/cart/variant/options/note/search, order submit | B | 03,04 | tablet flow, no duplicate |
| P04-08 | Order list/detail and item updates | B | 04 | filter, reason/history |
| P04-09 | KDS station board/timer/start/ready/serve | B+C | 05 | realtime across 2 clients |
| P04-10 | QA order+KDS+race tests; inventory adapter contract | C | 01–09 | kitchen flow and T13–17 |

Exit: cashier/waiter creates order, barista prepares, waiter serves; payment/kho integration next. Không go-live cho tới P13.

### Phase 5 — Payment, QR động payOS, invoice (P05)

Dependency: P04; P00 provider spike. Module M10.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P05-01 | Bills/payment attempts/transactions/allocations/refunds/webhook/invoice migrations | A | P04 | UQ references + invariant |
| P05-02 | Bill locking/split allocation totals and version | A | 01 | deterministic total/remainder |
| P05-03 | Payment provider interface, cash/manual, shift placeholder | A | 02 | cash/change, audit |
| P05-04 | payOS adapter create/status/cancel with official SDK/config | A | 02 | contract fixtures, timeout reconcile |
| P05-05 | QR checkout API, CREATING/PENDING/expiry/retry | A | 04 | exact due, no duplicate link |
| P05-06 | Signed webhook, event dedupe, txn + invoice + outbox | A | 05 | T18–22 |
| P05-07 | Reconciliation worker, over/under/late handling, refund | A+C | 06 | T21–23 and T48 |
| P05-08 | Checkout UI cash/QR/amount/expiry, socket status + poll | B | 03,05,06 | QR real staging or explicit sandbox |
| P05-09 | Invoice template 58/80mm, PDF/print, history | B+C | 06 | invoice once, reprint same |
| P05-10 | Reconcile/refund UI, permission approval/reason | B | 07 | cashier cannot approve refund |
| P05-11 | Payment contract/race/retry/provider outage QA | C | 01–10 | T18–23/T48, ledger equals verified amounts |

Exit: full checkout exact dynamic QR, verified payment state, refund/reconciliation tested. Merchant production activation is separate approved gate.

### Phase 6 — Inventory & purchase (P06)

Dependency: P04; P05 for sales/COGS report integration. M11–14.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P06-01 | Ingredients/unit conversions/stock items/balance/lot/ledger migrations | A | P02 | checks/nonnegative |
| P06-02 | Recipe version/snapshot/variant+topping & availability | A | 01 | derived quantity/historical unchanged |
| P06-03 | Reserve/consume/release/waste transaction and FEFO | A | 02,P04 | T24–25 |
| P06-04 | Stock receive/issue/adjust/count, audit/reconcile | A | 01 | T27 |
| P06-05 | Supplier/PO/receipt partial workflow/costing | A | 01 | T26 idempotent |
| P06-06 | Migrate temporary quantity to stock/recipe, activation guards | A | 02,03 | no dual source, seed mapping |
| P06-07 | Ingredients/recipe management UI, unit conversions/lot | B | 01,02 | form and cost preview |
| P06-08 | Inventory balances/ledger/stocktake/waste UI | B | 04 | validation and audit |
| P06-09 | Supplier/PO/receipt UI | C | 05 | partial receive |
| P06-10 | Integrate inventory alert/index fanout/POS disable | C | 03,P03 | out-of-stock variant and filter |
| P06-11 | Concurrency/stress and cost reconciliation tests | C | 01–10 | T24–27, ledger invariant |

Exit: physical stock matches ledger, availability recipe-based, no oversell, receipt/stocktake auditable.

### Phase 7 — CRM, promotion, employee, shift (P07)

Dependency: P01, P04–06. M15–17.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P07-01 | Customer/loyalty/tier/promotion/employee/shift schema | A | P05 | keys and policy |
| P07-02 | Points ledger/tier and refund reversal | C | 01,P05 | T28 |
| P07-03 | Promotion eligibility/calculation/usage reservation/stacking | A | 01,P04 | T29, snapshots |
| P07-04 | Shift open/cash movements/close/variance reconcile | A | 01,P05 | T30; integrate cashier required shift |
| P07-05 | Customer list/detail/tier/promo UI | B+C | 02,03 | masked PII, valid scopes |
| P07-06 | Employee/shift UI and permissions | B | 04 | role-based and closing cash |
| P07-07 | POS apply member/voucher, loyalty/race QA | B+C | 02–06 | discount and no duplicate earn |

Exit: loyalty, voucher, employee and ca integrated with sales/refund; no unauthorized modification.

### Phase 8 — Customer Website & QR Ordering (P08)

Dependency: P02–07. M06/M18.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P08-01 | Public API active menu/detail/availability | A | P06 | no admin/PII fields |
| P08-02 | QR table session scoped token verify/expiry/rate limit | A | P04 | T31 |
| P08-03 | Guest order submit/accept/track/checkout scoped | A | 02,P05 | T46, staff approval |
| P08-04 | Reservation overlap/no-show/contact APIs | C | P04 | booking lock, spam limit |
| P08-05 | Home/menu/detail/mobile search/filter and cart UI | C | 01,P03 | mobile 360px responsive |
| P08-06 | QR scan landing/order status/checkout UI reuse | B+C | 02,03 | live tracking and pay |
| P08-07 | Customer account/history/loyalty/booking/contact | C | P01,P07,04 | self only, form validation |
| P08-08 | Guest security/end-to-end UAT | C | 01–07 | T31–32/T46 |

Exit: khách quét QR, gọi món, chờ xác nhận, theo dõi pha chế, trả QR/cash, xem hóa đơn theo scope; booking/contact thật.

### Phase 9 — Dashboard, reports, notifications (P09)

Dependency: P05–08. M02/M19/M22.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P09-01 | Report query service metric definitions/date/filter | A | P05–07 | fixture BR-7.6 matches |
| P09-02 | Expense and profit/COGS/payment/shift/supplier reports | A | 01 | reconcile, no double count |
| P09-03 | Report export job, pagination, access controls | C | 01 | exact scope/user role |
| P09-04 | Dashboard KPI/charts/drilldown | B | 01 | reload and compare reports |
| P09-05 | Report screens and Excel export | B | 02,03 | date filters and empty state |
| P09-06 | Notification schema/outbox routing/dedupe | A+C | P03 | event scope and retry |
| P09-07 | Inbox/unread/socket/browser opt-in, critical email | B+C | 06 | T34 |
| P09-08 | Daily alerts low stock/expiry/reconcile/backup/shift | C | 06 | dedupe, threshold |
| P09-09 | Cross-report & notification QA | C | 01–08 | T33–34/T44 |

Exit: verified reporting source consistent, notifications durable and role-scoped.

### Phase 10 — AI chatbot, natural language and hybrid search (P10)

Dependency: P03, P08, P09; M20 AI-01/05 and M21.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P10-01 | AI provider adapter, budget/timeout/tool schema/flags | C | P00 | provider failure fallback |
| P10-02 | Embedding service/version/mapping, batch indexing | C | P03 | dimensions, reindex repeatable |
| P10-03 | Hybrid RRF (native or app), hard filters + hydration | A+C | 02 | ranking benchmark |
| P10-04 | Rule + LLM structured NL parser validated/resolve | C | 01,03 | example 30–50k filters |
| P10-05 | Chatbot prompt/tool orchestration, safe cart preview | C | 01,P08 | grounded product cards |
| P10-06 | Chat UI/feedback + natural search UI | B+C | 04,05 | price and availability current |
| P10-07 | Prompt injection, relevance and budget evaluation | C | 01–06 | T35/T39 + section 8.5 |

Exit: AI-01 and AI-05 operational, semantic results improve or documented fallback, hard filters correct.

### Phase 11 — AI OCR & Business Assistant (P11)

Dependency: P06, P09, P10. M20 AI-02/03.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P11-01 | Python OCR image/PDF preprocess/extract, private API | C | P00 | sanitized fixtures |
| P11-02 | Node OCR job queue/storage/extraction schema | C | 01,P10 | retry and status |
| P11-03 | Match supplier/ingredient, unit normalize, total/duplicate validation | A+C | 02,P06 | mismatch detected |
| P11-04 | OCR review UI editable fields/source image | B | 03 | confirm draft only |
| P11-05 | OCR draft-to-PO/receipt integration | A | 03 | no stock until receive |
| P11-06 | Business assistant report tools scoped/read-only | A+C | P09,P10 | known numeric answers |
| P11-07 | Business chat UI cited report/filter/drill-down | B+C | 06 | role access |
| P11-08 | OCR dataset/assistant evaluation & PII security | C | 01–07 | T36–37, metrics |

Exit: OCR creates verified draft, assistant uses real report tools, no write access.

### Phase 12 — Demand forecasting (P12)

Dependency: P06, P09, P10. M20 AI-04.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P12-01 | Dataset export per variant/date, stockout/holiday flags | A | P09 | anonymized and no leakage |
| P12-02 | Python baseline/seasonal rolling backtest | C | 01 | MAE/RMSE/WAPE |
| P12-03 | Train optional ML model, compare/choose fallback | C | 02 | actual baseline comparison |
| P12-04 | Forecast job/version/metrics persistence/predict | C | 03 | reproducible artifact |
| P12-05 | Convert forecasts to ingredient recommendation | A+C | 04,P06 | deterministic recipe calculation |
| P12-06 | Forecast dashboard actual/prediction/horizon/limitations | B | 04,05 | no auto purchase |
| P12-07 | Insufficient data and synthetic demo evaluation | C | 01–06 | T38, labels honest |

Exit: all 5 AI features demo independently; forecast data limits clearly shown.

### Phase 13 — Production hardening & release (P13)

Dependency: P00–12. All modules.

| ID | Task | Owner | Dep | Acceptance |
|---|---|---|---|---|
| P13-01 | Regression all EDU/BR/test cases, fix bugs | A+B+C | all | T01–48 result matrix |
| P13-02 | Security review RBAC/CSRF/XSS/SQLi/upload/AI/secrets | A+C | 01 | no unresolved high exploitable issues |
| P13-03 | Load/DB EXPLAIN/ES benchmark/frontend Lighthouse | A+B | 01 | documented environment and metrics |
| P13-04 | Monitoring/alerting/structured logs/health/runbooks | A+C | P09 | alert drill |
| P13-05 | Backup scripts and isolated restore drill | A | 04 | measured RPO/RTO, T41 |
| P13-06 | Prod compose/HTTPS/staging CI/CD/releases/rollback | A | 02,04 | deploy smoke without secrets |
| P13-07 | UX/accessibility/mobile/tablet/print device UAT | B | 01 | role scenario signed off |
| P13-08 | Provider acceptance/legal/privacy/merchant go-live checklist | A | P05,02 | approvals or unresolved production blocker noted |
| P13-09 | Docs OpenAPI, ERD, admin/operator user guide and demo script | C | all | matching implementation |
| P13-10 | Pilot release and feedback triage | A+B+C | 01–09 | go/no-go review, rollback available |

Exit: do not claim production ready if merchant/legal approvals, unresolved security, payment/stock invariant, restore or UAT gates fail. Deliver deployable staging and honest blockers if not yet authorized.

## 15. Nhóm 3 thành viên, workflow và tiến độ

| Workstream | A — Leader/Backend (đề xuất Dũng) | B — Frontend/UX | C — Fullstack/AI |
|---|---|---|---|
| P00–P03 | DB/API/Auth/Product/Search sync | Design/admin/Product UI | Import/export, search relevance/QA |
| P04–P06 | Order state, payment, inventory transactions | POS/KDS/checkout/kho UI | Socket, PO UI, integration testing |
| P07–P09 | Promo/shift/report service | CRM/dashboard/report UI | Loyalty, guest website, notifications |
| P10–P12 | Data tools/AI guardrails | AI UI/forecast | AI orchestration, OCR/ML/search hybrid |
| P13 | Deploy/security/restore | UAT/accessibility | Test evidence/docs |

Sprint 1 tuần: chọn tasks READY theo dependencies, estimate 1–5 points hoặc tách task >2 ngày, daily async update, demo cuối tuần, review checklist. Không xem task done chỉ vì code sinh xong. Branch feature/Pxx-yy, commit có ID, PR test evidence, reviewer một người khác. Bug critical P0 chặn release, P1 sửa trước phase exit, P2 backlog có deadline. Buffer thời gian ở cuối mỗi phase; nếu nhóm thiếu giờ, giảm độ tinh xảo UI hoặc dùng baseline forecast (vẫn đủ feature) trước khi cắt nghiệp vụ.

Progress tracker dùng issue board: BACKLOG → READY → IN_PROGRESS → REVIEW → QA → DONE; BLOCKED có lý do/owner. Mỗi issue gồm ID, module, dependencies, user story, API/DB changes, acceptance test IDs, estimate, owner, PR, evidence. Phase exit review ghi pass/fail, uncovered requirements, decisions, risks.

## 16. Risk register và quyết định cần xác minh

| Risk | Mức | Mitigation / owner |
|---|---|---|
| 16 tuần/3 người quá tải | Cao | A chia vertical slice, review scope hằng tuần; full feature tối thiểu, tránh polish quá mức |
| payOS merchant chưa đủ điều kiện/khóa thật | Cao | A spike P00, staging/mock contract, manual audited fallback; không tuyên bố live |
| QR late/duplicate hoặc timeout | Cao | A immutable ledger, reconcile, idempotency, race test |
| Kho âm do concurrent order | Cao | A lock/unique event/transaction, stress test |
| Dữ liệu bán lịch sử ít | Cao | C baseline/fallback, synthetic labeled, không hứa accuracy |
| AI API cost hoặc provider down | Trung bình | C quota/cache/circuit breaker/menu fallback |
| ES tốn RAM hoặc license/capability khác | Trung bình | A pin version, test license/RRF, Node fusion fallback, SQL fallback |
| OCR tiếng Việt kém | Trung bình | C benchmark preprocessing + review, không auto inventory |
| Remote QR abuse / PII leak | Cao | A/C session rotating challenge, scope, rate limit, redaction |
| Production pháp lý/tax/privacy | Cao | A review chuyên môn và merchant policy trước pilot thật |
| Đội không có máy in/thiết bị | Trung bình | B browser print/PDF simulation, test 58/80 khi có thiết bị |
| Mất mạng/VPS đơn lẻ | Cao | A backup, recovery runbook, no false acceptance; offline full sau V2 |
| Repo cũ có migration/contract sai khác | Trung bình | A audit P00, compatibility migration, không rewrite mù |

Chi phí tham khảo lập ngân sách, **không phải báo giá hiện hành**: VPS/domain, backup/storage, ES RAM, LLM/embedding/OCR compute, merchant fees, thiết bị in. Bắt đầu staging nhỏ, benchmark tài nguyên, lấy báo giá/điều kiện thật trước mua. Tránh cam kết production trên VPS 2GB khi chạy ES+MySQL+AI cùng máy.

## 17. Kịch bản demo và tiêu chí hoàn thành tổng thể

### 17.1 Demo giảng viên (10–15 phút)

1. Login owner, thêm danh mục/sản phẩm đủ Product fields; 26+ mẫu, page 10/15; tìm tên/code, lọc giá; xem detail, edit, checkbox, duplicate một/nhiều, delete/restore; import preview lỗi rồi commit hợp lệ; export, ẩn cột, phím tắt.
2. Tìm "ca phe sua", typo "machaa", giá 30–50k, NL "trà dưới 50k"; cho thấy Elasticsearch và fallback.
3. Mở bàn, khách quét QR hợp lệ, gọi món + topping; POS nhận đơn; KDS realtime, pha chế; tồn kho theo recipe giảm đúng lúc.
4. Chọn QR động, hiện amount/nội dung; demo sandbox có nhãn hoặc giao dịch test merchant đã được phê duyệt; webhook verifies, invoice/receipt, UI paid, dashboard. Không dùng QR hình giả để tuyên bố đã tích hợp.
5. OCR phiếu nhập → sửa field → draft → confirm receipt có quyền; kho tăng.
6. Chatbot gợi ý theo ngân sách; business assistant trả tổng doanh thu khớp report; forecast hiển thị 7 ngày và recommendation, nêu dataset giả lập nếu dùng.
7. Role test barista không refund; dashboard/notification, backup/restore evidence, Swagger và test report.

### 17.2 UAT tại quán pilot

- Manager nhập menu, công thức, nhà cung cấp/tồn kho đầu kỳ; cashier mở ca/mở bàn/POS/checkout; barista start/ready; waiter serve; customer mobile QR/order/pay.
- Một bill split, một refund, một món hết nguyên liệu, một phiếu nhập, một đối soát cuối ca; report khớp ledger. Test mất ES/AI vẫn bán cash; không mô phỏng chuyển tiền thật khi chưa được cho phép.
- Ghi feedback thời gian thao tác, lỗi, thiết bị trình duyệt/máy in, retry mạng, training. Go/no-go meeting và issue log.

### 17.3 Final Definition of Done

- [ ] 22 module implement và review; 14 phase exit evidence.
- [ ] EDU-01–16 mapping đầy đủ, toàn bộ Product requirement pass, ít nhất 5 form thực.
- [ ] 5 AI features hoạt động với dữ liệu được kiểm soát; đánh giá/cảnh báo rõ.
- [ ] Elasticsearch lexical, fuzzy, autocomplete, range, hybrid, global scoped, index sync và SQL fallback.
- [ ] QR động payOS real contract + verified webhook + idempotent financial ledger + invoice & reconciliation; production merchant approval nếu live.
- [ ] End-to-end gọi món → pha chế → phục vụ → thanh toán → stock/loyalty/report.
- [ ] Inventory transaction, reservation/consume/waste, purchase/stocktake, no negative stock.
- [ ] RBAC, object-level scope, audit, validation/security check.
- [ ] Dashboard/report/shift totals reconciled, PII export scope.
- [ ] Responsive desktop/tablet/mobile, UI loading/error/empty, keyboard.
- [ ] T01–48 executed and evidence; severity issues resolved or documented go/no-go.
- [ ] Docker Compose, staging HTTPS, migration/seed, CI, monitoring, backup isolated restore.
- [ ] Documentation: SRS, business rules, ERD, OpenAPI, runbook, user guide, demo script, test results and team contributions.
- [ ] Merchant/legal/privacy review and UAT approved before serving real customers.

## 18. Documentation references and implementation checks

Official references checked while preparing this plan (29/12/2026). They are implementation starting points, not substitutes for confirming exact installed release and merchant account capabilities.

- payOS — Webhook thông tin thanh toán: https://payos.vn/docs/du-lieu-tra-ve/webhook/
- payOS — FAQ/signature: https://payos.vn/docs/cau-hoi-thuong-gap/
- Elastic — Hybrid search: https://www.elastic.co/docs/solutions/search/hybrid-search
- Elastic — Approximate kNN examples: https://www.elastic.co/docs/solutions/search/vector/knn/approximate-knn-query-examples
- OWASP — REST Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html

Before implementation, verify exact SDK methods, payload schema, signature calculation, limits, payment event semantics, sandbox access, refund support, package license/feature tier; pin versions, add contract tests. For production, verify Vietnamese invoicing/tax/privacy obligations and provider terms separately. No current merchant account or repository source was supplied for this planning turn; all completion estimates, metrics and architecture choices are proposed targets.

**End of Master Plan V2.0**
