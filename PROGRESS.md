# Aroma Coffee · V2.0

| ID | Công việc | Chủ trì | Phụ thuộc | Nghiệm thu | Trạng thái | Thực hiện và kiểm thử |
|---|---|---|---|---|---|---|
| P00-01 | Audit repo Aroma cũ nếu có, liệt kê implemented/missing/broken | A | — | inventory code, test actual, gap map 22 module | DONE | Kiểm kê môi trường và đối chiếu 124 ID riêng biệt, 22 module đạt. Xem docs/testing/environment.md |
| P00-02 | Git repo/branch protection/PR template, issue IDs, coding standards | A | 01 | CI stub, reviewer rule, README | DONE | PR #1, template, hướng dẫn, bảo vệ main đã xác minh qua GitHub API với check verify và 1 reviewer. |
| P00-03 | Wireframe 3 surfaces, route/navigation, design token | B | 01 | Product, POS, KDS, QR checkout, mobile prototypes approved | DONE | Người dùng duyệt luồng quản trị, POS, KDS và QR. 5 phác thảo, SRS, token, Playwright 360, 768, 1280px đều đạt. |
| P00-04 | ERD/migration base stores/settings, seed dev, data dictionary | A | 01 | migration fresh, DB constraints | DONE | 001 stores, 002 settings, checksum, ERD và seed. MySQL 8.4 fresh và lặp đạt, BIGINT, UQ, FK, CHECK đạt. |
| P00-05 | React/Vite/Express/FastAPI skeleton, lint/tests | A+B+C | 02 | npm ci, pytest, health endpoints | DONE | React/Vite, Express và FastAPI. npm ci --ignore-scripts, lint, build, 3 test API và pytest health đạt. |
| P00-06 | Compose MySQL/Redis/Nginx + optional ES/AI profiles | A | 04,05 | one command start/stop; no public DB | DONE | Docker 6/6 healthy gồm ES và AI. Nginx duy nhất bind 127.0.0.1:8080. DB test lại đạt. |
| P00-07 | OpenAPI conventions, errors, logging/request ID, auth policy ADR | A | 05 | schema validation + sample endpoints | DONE | OpenAPI 3.0.3, ADR 002, request ID, lỗi và log. Vitest 4/4 gồm schema, 503, 413, 400 và 404. |
| P00-08 | Threat model and payment/ES/AI provider feasibility spike | C | 01 | documented sandbox access, license/model choices, risks | DONE | Threat model và spike payOS, ES, AI. Đối chiếu tài liệu payOS, không sandbox riêng, chưa giao dịch. Xem docs/testing/threat-model.md. |
| P00-09 | CI lint/build/test, dev seed; task board | C | 05,06 | CI green on sample commit | DONE | Workflow verify và board 124 task. GitHub Actions 52479413351 đạt, gồm clean install, build, 6 Vitest, 1 pytest, 6 Playwright, migration và seed. |
| P01-01 | users/roles/permissions/user_roles/reset/refresh/audit migrations | A | P00 | FK/UQ + secure seed owner | DONE | 003–013, owner bcrypt, 6 role và audit. MySQL 8.4 xác minh khóa chéo store, hash, trigger chống sửa/xóa đạt. |
| P01-02 | register/login/logout/hash/refresh rotation | A | 01 | T01–02 | DONE | Đăng ký chỉ CUSTOMER, bcrypt, JWT, cookie, logout, CSRF và rotation. MySQL HTTP test gồm reuse thu hồi family đạt. |
| P01-03 | reset/change password, revoke session, rate limits | A | 02 | expired/reset reuse denied | DONE | Kiểm thử MySQL và mock mail đạt cho reset hết hạn, reuse, đổi mật khẩu và 429 sau 20 yêu cầu. |
| P01-04 | permission middleware, store/object scope, last owner rule | A | 01 | T03/T45 | DONE | Middleware kiểm tra JWT, phiên, quyền và scope. API khách bị 403, khóa và hạ owner cuối 409, đọc role và quyền đạt. |
| P01-05 | Login/register/reset/profile/session UI + guards | B | API contract | E2E forms validate, logout redirects | DONE | Login, đăng ký, forgot/reset, hồ sơ, đổi mật khẩu, thiết bị và guard. E2E đăng ký, đăng nhập, guard, phiên, logout trên 3 viewport đạt. SMTP thật chưa cấu hình. |
| P01-06 | Staff user/role UI, admin nav by permission | B | 04 | owner only controls sensitive rights | DONE | UI owner quản trị nhân viên và vai trò. E2E owner thấy bảng quyền, danh sách tài khoản trên cả 3 viewport. API gán barista và khóa user đạt. |
| P01-07 | Audit service/redaction, tests/security baseline | C | 02,04 | action logged, no secrets | DONE | Nhật ký append-only theo store, allowlist metadata, audit reuse, cấm sửa/xóa và không lộ email trong danh sách. MySQL API và trigger test đạt. |
| P02-01 | Products/categories/variants/toppings/options/files migrations | A | P01 | all EDU fields, indexes, UQ | DONE | Migration 014–022. Kiểm thử MySQL từ chối giá và tồn âm, mã trùng, hai size mặc định, xóa danh mục đang dùng. Nhiều size phụ và số thập phân đạt. |
| P02-02 | CRUD category/product + detail, version conflict, soft delete/restore | A | 01 | T04–06 API | DONE | API danh mục và sản phẩm, DTO, version, xóa mềm và khôi phục. MySQL HTTP T04–06 kiểm tra trùng mã, stale, xóa và phục hồi đạt. |
| P02-03 | MySQL normalized search, filters, pagination 10/15, sort | A | 02 | exact/diacritics/range | DONE | Tìm tên, mã, mô tả và lọc giá. 26 món phân trang 10/10/6 và 15/11, dấu và không dấu, khoảng 30–50k và từ chối limit 20 đạt. |
| P02-04 | Bulk delete and duplicate, unique code, audit, idempotency | A | 02 | T06–07 atomic | DONE | T07 đồng thời hai khóa sinh 6 ID, cùng khóa replay, khác body 409, rollback bulk-delete nếu thiếu ID. Draft quantity 0. |
| P02-05 | Upload/storage, file permissions, sanitized image | C | 01 | invalid MIME rejected, shared key | DONE | MIME kiểm tra bằng Sharp, WebP, quota, volume riêng. Test multipart ảnh thật, tệp sai và chặn xóa ảnh dùng chung đạt. |
| P02-06 | Import XLSX/CSV/JSON/XML parser, template, preview/commit | C | 02 | T08/XXE limits | DONE | 4 định dạng và preview/commit có quyền. Unit roundtrip 4 loại, XML DTD bị chặn. API rollback khi có lỗi và commit lặp chỉ tạo một sản phẩm đạt. |
| P02-07 | Export scope/async job formats, CSV safe | C | 03 | T09 roundtrip | DONE | 4 định dạng, scope filtered và selected đạt, xuất nền fixture trên 510 sản phẩm qua worker và tải đúng job đạt. Ngưỡng 500, tối đa 50.000. |
| P02-08 | Product table/search/filter/page/sort/checkbox | B | API contract | 10/15, bulk UX | DONE | Bảng, tìm kiếm, sắp xếp và checkbox. Playwright 3 viewport đạt, API 10/15 không lặp ID. |
| P02-09 | Add/edit/detail/product trash/category/variant/topping forms | B | 02 | validation, image preview, restore | DONE | CRUD, detail, category, size, topping, options, ảnh và khôi phục. E2E vòng đời món và API options đạt. |
| P02-10 | Duplicate/bulk import-export UI + progress/error rows | B | 04,06,07 | T07–09 E2E | DONE | Sao chép chọn dòng, preview lỗi, chặn nhập, tải XLSX qua Chrome đạt. API bulk đồng thời đạt. |
| P02-11 | Column preferences, shortcuts and help, accessibility | B | 08 | T10 | DONE | Phím tắt, tooltip, cột tài khoản. E2E Alt+N/F/S, Esc, lưu cột và reload đạt. |
| P02-12 | Full EDU-03..14 QA/checklist with fixture 26+ items | C | 01–11 | evidence screenshots/test report | DONE | Đối chiếu EDU-03–14 trong docs/testing/P02.md. 18 E2E, 11 Vitest, API MySQL và audit npm đạt. |
| P03-01 | ES settings/security, mapping alias, analyzer VN test | A | P02 | _analyze đầu vào có/không dấu | DONE | ES 8.17.0 client 8.17.1. Index QA có xác thực, _analyze trả ca phe sua da giống nhau cho hai chuỗi có và không dấu. |
| P03-02 | Transactional outbox + worker/DLQ + event version | A | 01 | rollback/no event, replay safe | DONE | Migration 024–025, outbox, BullMQ, lease, retry và DLQ. Rollback, giao worker và sự kiện cũ 409 đạt. Một mẫu 466 ms. |
| P03-03 | Backfill/reindex alias scripts, import/category fanout | A | 02 | count/sample check, rebuild | DONE | Hai lần backfill 840 document gồm tombstone, kiểm đếm và đổi alias, giữ lại index cũ. Fanout category/topping theo lô 100. |
| P03-04 | Search repository BM25/exact/fuzzy/prefix/synonyms/range | C | 01 | query test matrix | DONE | BM25, exact code, synonym, fuzzy và prefix, nested price. Tìm coffee, matchaa, tra dao và SP001 đạt. |
| P03-05 | Facets, suggestion, sort, hydration and MySQL fallback | C | 04 | T11–12 | DONE | Lọc, facets, sort, hydrate MySQL. Tắt kết nối ES trong process test trả degraded true và SP001. Giá variant 40.000 đúng. |
| P03-06 | Search UI autocomplete/debounce, filters/range/highlight | B | 04 | no stale responses, mobile | DONE | Menu autocomplete 250 ms, lọc giá, sort và highlight text. E2E 3 viewport đạt. |
| P03-07 | Global search Ctrl+K permission-scoped resource adapters | B+C | 05 | denied resource invisible | DONE | Ctrl+K có sản phẩm, nhân viên, đơn, hóa đơn, nguyên liệu, NCC, khách và báo cáo. Chrome 3 cỡ mở Lợi nhuận. HTTP owner thấy báo cáo, waiter không thấy tài nguyên bị cấm. |
| P03-08 | Benchmark lexical, index lag and outage/retry | C | 02–07 | metrics + test results | DONE | 94 ca dev, 10k synthetic 50 đồng thời p95 ES 163 ms. p95 20 sự kiện tới SENT 552 ms. Kết nối lỗi, retry qua worker thật và stale version đạt. |
| P04-01 | Areas/tables/sessions/orders/items/history migrations | A | P02 | one active session and FK | DONE | 026–032, 2 khu, 20 bàn, khóa duy nhất phiên đang mở. MySQL migrate và seed đạt. |
| P04-02 | Session open/close/move/merge transactional service | A | 01 | T14, no orphan orders | DONE | Khóa theo thứ tự, chuyển ghép đóng, audit, outbox. T14 chạy song song một thành công một 409. Chuyển ghép đóng đạt. |
| P04-03 | Price calculator, options/toppings, snapshots and quote | A | P02 | T13 fixture | DONE | Quote và snapshot từ MySQL. T13 đạt với size, topping, tùy chọn, số lượng sai và giá giả mạo. |
| P04-04 | Order state machine item/order, confirm/cancel/add/complete | A | 01,03 | T15–16, version/idempotency | DONE | API đơn, sửa dòng chờ, lý do và lịch sử. MySQL T15 đồng thời cùng khóa, T16 sai bước, thêm món khi READY và chặn hoàn tất chưa trả đạt. |
| P04-05 | Socket auth rooms, outbox delivery, REST resync | C | P03,04 | T17 auth/reconnect | DONE | WebSocket qua Nginx kiểm tra origin, JWT, quyền, outbox, đồng bộ REST. Playwright 768 hai client T17 đạt. |
| P04-06 | Floor map, table management, transfer UI | B | 02 | occupancy and session status | DONE | Sơ đồ, CRUD khu, quản lý và ghép chuyển bàn. Playwright mở/đóng và cập nhật trạng thái 768 đạt, MySQL T14 đạt. |
| P04-07 | POS menu/cart/variant/options/note/search, order submit | B | 03,04 | tablet flow, no duplicate | DONE | POS, size, topping, ghi chú, quote, thêm món và khóa chống trùng. Playwright 768 tạo đơn từ SP001 đạt, T15 đạt. |
| P04-08 | Order list/detail and item updates | B | 04 | filter, reason/history | DONE | Lọc đơn, lịch sử, lý do hủy, sửa món. Playwright 768 đọc lại lịch sử và MySQL sửa dòng đạt. |
| P04-09 | KDS station board/timer/start/ready/serve | B+C | 05 | realtime across 2 clients | DONE | Trạm pha và bếp, đồng hồ, báo âm, thao tác theo quyền. Hai trình duyệt 768 đạt T17 kể cả chủ động đóng WebSocket rồi đồng bộ lại. |
| P04-10 | QA order+KDS+race tests; inventory adapter contract | C | 01–09 | kitchen flow and T13–17 | DONE | T13–17, 6 Playwright, waiter và barista thật qua API, chặn chéo quyền và thu hồi socket đạt. Adapter tồn đơn vị bán khóa hàng, rollback giá và race giữ tồn đạt. Chi tiết docs/testing/P04.md. |
| P05-01 | Bills/payment attempts/transactions/allocations/refunds/webhook/invoice migrations | A | P04 | UQ references + invariant | DONE | MySQL đã áp dụng 034–042. payment-schema.js đạt kiểm tra unique ref, một yêu cầu đang mở, một hóa đơn mỗi bill, từ chối số âm và rollback. |
| P05-02 | Bill locking/split allocation totals and version | A | 01 | deterministic total/remainder | DONE | Chia theo dòng hoặc số tiền, khóa phiên bản, hủy nhóm chưa trả. MySQL bills.js đạt, phân bổ chính xác theo 384 cách chia và fixture 120.000 đồng. |
| P05-03 | Payment provider interface, cash/manual, shift placeholder | A | 02 | cash/change, audit | DONE | Provider cash và manual, ca mở có kiểm tra nhân viên, tiền thừa, audit, invoice. cash.js trên MySQL rollback đạt cả trả một phần và chặn thu lặp. |
| P05-04 | payOS adapter create/status/cancel with official SDK/config | A | 02 | contract fixtures, timeout reconcile | DONE | SDK @payos/node 2.0.6, timeout 8 giây, không retry tạo link. Kiểm tra chữ ký SDK, sửa payload, thiếu cấu hình, create/status/cancel offline đạt. Không có giao dịch thật. |
| P05-05 | QR checkout API, CREATING/PENDING/expiry/retry | A | 04 | exact due, no duplicate link | DONE | T18 QR đúng số tiền, timeout giữ mã cũ. Router và poll đã nối. attempts.js đạt gửi đồng thời một lần, chặn trùng, truy vấn đúng mã sau timeout và xác nhận hết hạn qua provider. |
| P05-06 | Signed webhook, event dedupe, txn + invoice + outbox | A | 05 | T18–22 | DONE | Webhook SDK kiểm tra chữ ký, mã hóa dữ liệu, ledger, invoice và outbox. webhook.js MySQL đạt gửi lặp 10 lần, sai chữ ký, mã lạ, trả thiếu rồi đủ, thừa, trễ và T48. Không gọi merchant. |
| P05-07 | Reconciliation worker, over/under/late handling, refund | A+C | 06 | T21–23 and T48 | DONE | Poll/backoff và quét ngày đúng một lượt, đối soát mã trễ, hai khoản thừa, hoàn có phê duyệt và audit. MySQL attempts, webhook, cash, payment-race đạt. |
| P05-08 | Checkout UI cash/QR/amount/expiry, socket status + poll | B | 03,05,06 | QR real staging or explicit sandbox | DONE | Thu tiền, QR, đồng hồ và poll. Chrome 768 hiển thị rồi ẩn QR fixture Playwright không thể thanh toán. Thu cash, change, in PDF 360/768/1280 đạt. Chưa có merchant. |
| P05-09 | Invoice template 58/80mm, PDF/print, history | B+C | 06 | invoice once, reprint same | DONE | PDFKit nhúng DejaVu Sans, 58/80 mm, lịch sử và in lại. MySQL cash.js so từng byte PDF in lại đạt, Chrome nhận PDF sau thanh toán đạt. |
| P05-10 | Reconcile/refund UI, permission approval/reason | B | 07 | cashier cannot approve refund | DONE | Tabs giao dịch, đối soát, yêu cầu và duyệt hoàn, ghi lý do. Playwright 360/768 mở được, API thu ngân không được duyệt hoặc xem đối soát đạt 403. |
| P05-11 | Payment contract/race/retry/provider outage QA | C | 01–10 | T18–23/T48, ledger equals verified amounts | DONE | T18–23/T48 đã chạy qua MySQL và hợp đồng SDK offline. Race cash/QR, timeout, replay, đối soát, hoàn, in lại và kiểm tra quyền đạt. Xem docs/testing/P05.md. Chưa live. |
| P06-01 | Ingredients/unit conversions/stock items/balance/lot/ledger migrations | A | P02 | checks/nonnegative | DONE | 047–063 áp dụng MySQL. stock-schema.js rollback đạt ràng buộc đúng một nguồn, tồn không âm và reserved không vượt on_hand. Trước chuyển đổi có 12 dòng QUEUED, tổng giữ 12. |
| P06-02 | Recipe version/snapshot/variant+topping & availability | A | 01 | derived quantity/historical unchanged | DONE | Công thức phiên bản và định lượng cộng gộp variant/topping bằng Decimal. MySQL recipe.js đạt 1kg = 1000g, không trộn ml, 5 phần và snapshot cũ giữ nguyên. |
| P06-03 | Reserve/consume/release/waste transaction and FEFO | A | 02,P04 | T24–25 | DONE | T24 transaction tranh tồn trên MySQL đạt đúng một 409 và một giữ thành công. T25 FEFO, release, consume và waste đạt. T15–16 hồi quy đạt. |
| P06-04 | Stock receive/issue/adjust/count, audit/reconcile | A | 01 | T27 | DONE | Nhập, xuất, điều chỉnh, kiểm kê, cảnh báo định kỳ và đối soát. T27 MySQL đạt FEFO, lô hết hạn, chênh lệch. check-stock HTTP và monitor đạt. |
| P06-05 | Supplier/PO/receipt partial workflow/costing | A | 01 | T26 idempotent | DONE | T26 MySQL nhận 40 và 60, giá vốn bình quân 13. check-stock API nhà cung cấp, PO hai đợt, replay cùng khóa, quy đổi và sổ khớp. |
| P06-06 | Migrate temporary quantity to stock/recipe, activation guards | A | 02,03 | no dual source, seed mapping | DONE | Chuyển tồn hàng đóng gói và map 25 đồ uống, 5 bánh, 2 topping. Seed lặp sau migrate đạt, giữ đủ 12 QUEUED, sổ khớp. Quantity do kho cập nhật và chặn chỉnh tay. |
| P06-07 | Ingredients/recipe management UI, unit conversions/lot | B | 01,02 | form and cost preview | DONE | Danh sách, tạo sửa nguyên liệu, quy đổi, gắn recipe theo size và topping, xem giá vốn bản nháp. Chrome 360/768/1280 tạo nguyên liệu đạt. MySQL recipe.js đạt. |
| P06-08 | Inventory balances/ledger/stocktake/waste UI | B | 04 | validation and audit | DONE | Nhập, xuất, waste, điều chỉnh, kiểm kê có phiên bản và sổ. Chrome 360/768/1280 tạo nguyên liệu, nhập 2kg hiển thị 2000g đạt. MySQL T27 đạt. |
| P06-09 | Supplier/PO/receipt UI | C | 05 | partial receive | DONE | Nhà cung cấp, liên kết, tạo sửa PO, đặt, nhập từng phần và xác nhận. Chrome 3 kích thước mở tab đạt. MySQL T26 đạt. |
| P06-10 | Integrate inventory alert/index fanout/POS disable | C | 03,P03 | out-of-stock variant and filter | DONE | Cache khả dụng theo size, fanout outbox, POS loại size hết, SQL và ES theo variant, quét cảnh báo và hết hạn. Monitor chống trùng và bộ lọc SP030 khi giữ hết đạt. |
| P06-11 | Concurrency/stress and cost reconciliation tests | C | 01–10 | T24–27, ledger invariant | DONE | T24–27 và 8 giao dịch tranh tồn, không lệch balance/lot/ledger. 9 Chrome đạt. HTTP check-stock, lint, 11 Vitest, pytest và build đạt. Xem docs/testing/P06.md. |
| P07-01 | Customer/loyalty/tier/promotion/employee/shift schema | A | P05 | keys and policy | DONE | 066–075 đã chạy MySQL, seed 4 hạng, gắn user, unique và khóa ngoại. cash.js tạo thành viên, giao dịch và hoàn đạt. |
| P07-02 | Points ledger/tier and refund reversal | C | 01,P05 | T28 | DONE | Sổ điểm, cập nhật hạng theo chi tiêu ròng, hoàn đảo điểm theo phần còn lại. cash.js T28 chỉ cộng khi hoàn tất và trả đủ, gọi lặp không tăng, hoàn đảo đúng. |
| P07-03 | Promotion eligibility/calculation/usage reservation/stacking | A | 01,P04 | T29, snapshots | DONE | Phân bổ theo dòng, mã cố định, phần trăm, combo, mua X tặng Y, khung giờ, cap và giữ lượt. MySQL T29 qua middleware idempotency chỉ một đơn giữ lượt cuối, khóa/hủy và qua nửa đêm đạt. |
| P07-04 | Shift open/cash movements/close/variance reconcile | A | 01,P05 | T30; integrate cashier required shift | DONE | Mở ca, movement, khóa chốt, chênh lệch, duyệt độc lập, chặn ca có QR chưa xong. T30 MySQL đạt kỳ vọng 110000, thực 109000, lệch -1000 và chặn giao dịch sau chốt. |
| P07-05 | Customer list/detail/tier/promo UI | B+C | 02,03 | masked PII, valid scopes | DONE | Tra khách, thẻ thành viên, lịch sử, hạng, cấu hình ưu đãi và Ctrl+K theo quyền. Chrome 360 tạo khách và voucher, che số đạt. check-people.js kiểm tra self, 403 và ghi điểm lặp đạt. |
| P07-06 | Employee/shift UI and permissions | B | 04 | role-based and closing cash | DONE | Phân quyền nhân viên, lịch làm và quỹ ca. check-shift.js chặn lịch trùng, chấm công, thu chi, chốt lệch -1, từ chối thu ngân duyệt, chủ duyệt thành công. Chrome 360/768/1280 đạt. |
| P07-07 | POS apply member/voucher, loyalty/race QA | B+C | 02–06 | discount and no duplicate earn | DONE | POS chọn thành viên, xác thực mã, lập và chia bill theo giá sau giảm. Chrome 9/9 gồm mã chỉ cho thành viên giảm 1000 đồng và thanh toán. MySQL T28–30 đạt, không cộng trùng, chặn SKU ngoài phạm vi. |
| P08-01 | Public API active menu/detail/availability | A | P06 | no admin/PII fields | DONE | GET public/categories, menu, products theo slug và ảnh active. check-menu.js HTTP đạt, không trả cost, tồn, định danh nội bộ cửa hàng hoặc PII. Kiểm tra giá size và availability theo recipe. |
| P08-02 | QR table session scoped token verify/expiry/rate limit | A | P04 | T31 | DONE | Mã bàn 8 số mỗi 5 phút, JWT guest giới hạn tối đa 2 giờ và hạn phiên, kiểm tra trạng thái DB và giới hạn thử mã. T31 qua HTTP chặn QR tĩnh, PIN sai, quyền nội bộ và mã/token sau đóng bàn. |
| P08-03 | Guest order submit/accept/track/checkout scoped | A | 02,P05 | T46, staff approval | DONE | API gửi đơn guest, nhân viên xác nhận trước pha, tracking, payOS và trạng thái theo token. T46 MySQL với adapter test đạt, 2 lần checkout chỉ tạo 1 liên kết, khách cùng bàn khác nhận 404, sau đóng nhận 401. |
| P08-04 | Reservation overlap/no-show/contact APIs | C | P04 | booking lock, spam limit | DONE | 077–078, API đặt bàn, tự xếp, xác nhận, hủy, liên hệ và xử lý. check-booking.js tranh cùng bàn chỉ 1 thành công. booking.js kiểm tra job hết hạn, no-show ghi audit đúng một lần, giới hạn spam và SMTP test đạt. |
| P08-05 | Home/menu/detail/mobile search/filter and cart UI | C | 01,P03 | mobile 360px responsive | DONE | Trang chủ minh họa phin, menu API tìm kiếm và lọc, chi tiết tùy chọn, giỏ trong phiên. Chrome shop và search 6/6 ở 360/768/1280, không tràn và giữ giỏ khi tải lại. Đã xem ảnh mobile. |
| P08-06 | QR scan landing/order status/checkout UI reuse | B+C | 02,03 | live tracking and pay | DONE | Xác nhận bàn qua mã, giỏ theo phiên, theo dõi trạng thái 4 giây, QR chờ xác minh và hóa đơn theo token. Chrome 360 staff duyệt đến thu tiền mặt, hóa đơn, đóng thu hồi đạt. T46 adapter thử đã kiểm tra hóa đơn sau QR. |
| P08-07 | Customer account/history/loyalty/booking/contact | C | P01,P07,04 | self only, form validation | DONE | Thành viên đăng nhập trước xác nhận bàn, điểm và lịch sử đơn/đặt bàn self, form liên hệ và quản lý phản hồi. Chrome 360 tài khoản mới gọi món, thanh toán, thấy điểm và đơn của mình, đặt bàn và gửi liên hệ đạt. |
| P08-08 | Guest security/end-to-end UAT | C | 01–07 | T31–32/T46 | DONE | T31, T32, T46 đạt. Chrome 6/6, HTTP và MySQL chống replay, phạm vi cùng bàn, duyệt trước thu, hóa đơn và chặn spam. QA dùng URL QR và adapter payOS dev, chưa có xác nhận pilot. |
| P09-01 | Report query service metric definitions/date/filter | A | P05–07 | fixture BR-7.6 matches | DONE | Báo cáo cash basis theo khoản đã phân bổ, chia discount theo lũy kế, tính refund đúng ngày, area/method, timezone, date và version policy. T33–44 MySQL qua mốc 17h UTC đạt 125000 - 5000 - 20000 = 100000. |
| P09-02 | Expense and profit/COGS/payment/shift/supplier reports | A | 01 | reconcile, no double count | DONE | Migration 079, API chi phí và phê duyệt có audit, báo cáo tiền, hoàn, COGS, lợi nhuận, tồn, NCC, ca, giờ, khách, promo và món. T33 chạy đủ 13 truy vấn trong rollback, chi phí duyệt 15000 còn 85000. |
| P09-03 | Report export job, pagination, access controls | C | 01 | exact scope/user role | DONE | Worker phân loại export, kiểm tra report.read/export, đúng cửa hàng và chủ job, hạn tải 24 giờ. check-reports.js HTTP dashboard và 13 loại báo cáo, job XLSX/CSV, chặn đường tải chéo catalog đạt. |
| P09-04 | Dashboard KPI/charts/drilldown | B | 01 | reload and compare reports | DONE | Dashboard lọc ngày, khu vực, phương thức, số bàn, cảnh báo ca, giờ, top, nhật ký và drilldown. check-reports.js tổng ngày khớp. Chrome 360 tải lại và chuyển bảng doanh thu thành công. |
| P09-05 | Report screens and Excel export | B | 02,03 | date filters and empty state | DONE | Màn hình 13 báo cáo, phân trang, bộ lọc, lập duyệt chi, xuất Excel và CSV. Chrome 360/768/1280 tải lại, drilldown, XLSX và Ctrl+K lợi nhuận đạt sau sửa payload format. |
| P09-06 | Notification schema/outbox routing/dedupe | A+C | P03 | event scope and retry | DONE | Migration 080, ghi sự kiện cùng transaction, định tuyến theo quyền, chống lặp recipient/event/type và retry backoff. MySQL T34 phát hai lần chỉ một thông báo, không cấp ngoài quyền. |
| P09-07 | Inbox/unread/socket/browser opt-in, critical email | B+C | 06 | T34 | DONE | Inbox, chưa đọc, từng mục/toàn bộ, thông báo socket theo người, đồng bộ lại khi reconnect, opt-in browser và SMTP có retry. T34 Chrome 3 cỡ nhận đơn ngay khi mở hộp thư và xác minh readAt qua API. MySQL + SMTP test đạt. |
| P09-08 | Daily alerts low stock/expiry/reconcile/backup/shift | C | 06 | dedupe, threshold | DONE | Cảnh báo theo ngày Việt Nam về tồn, hạn, đối soát, lệch ca, quá 12h, lỗi search, thiếu xác nhận backup trong 24h và báo cáo. Chạy daily 2 lần trên MySQL kiểm tra mỗi sự kiện chỉ có 1 dòng. Backup thật ở P13. |
| P09-09 | Cross-report & notification QA | C | 01–08 | T33–34/T44 | DONE | T33/T44 đối chiếu MySQL, HTTP, XLSX và CSV. T34 phân quyền, dedupe, socket và readAt đạt. Chrome hồi quy 12/12. |
| P10-01 | AI provider adapter, budget/timeout/tool schema/flags | C | P00 | provider failure fallback | DONE | Adapter có cờ tính năng, schema, giới hạn token theo ngày cửa hàng và phiên, timeout và ngắt sau 3 lỗi. MySQL 081 và provider.js đạt với HTTP mock, chưa có khóa LLM. |
| P10-02 | Embedding service/version/mapping, batch indexing | C | P03 | dimensions, reindex repeatable | DONE | E5 ONNX CPU riêng tư, token, batch 16 và vector cosine 384 chiều. Pytest 3 đạt. Hai lần chuyển alias ES v2 cùng 873 tài liệu sau khi AI sẵn sàng. |
| P10-03 | Hybrid RRF (native or app), hard filters + hydration | A+C | 02 | ranking benchmark | DONE | RRF 50+50 cùng bộ lọc và hydrate, dự phòng BM25/MySQL. 94 ca đạt Recall@10 1 cả hai, MRR 1 so với 0,9512 và nDCG 1 so với 0,9634. Giữ SEARCH_HYBRID=false. |
| P10-04 | Rule + LLM structured NL parser validated/resolve | C | 01,03 | example 30–50k filters | DONE | POST search/natural, phân tích khoảng giá, nhóm món, tag, tồn và loại cà phê theo công thức. 45/45 câu mẫu đạt, phát hiện mâu thuẫn, giữ trần UI. Ví dụ 30–50k cùng 10 món trên ES và MySQL. |
| P10-05 | Chatbot prompt/tool orchestration, safe cart preview | C | 01,P08 | grounded product cards | DONE | Tư vấn theo danh mục, tra cứu trạng thái qua guest và token đơn, xem giỏ trên thiết bị, chọn cỡ qua trang món. Kiểm tra 41 câu với 84 thẻ khớp dữ liệu, cần thêm ca có món hết thật và duyệt thủ công ở P10-07. |
| P10-06 | Chat UI/feedback + natural search UI | B+C | 04,05 | price and availability current | DONE | Hỏi quầy, lịch sử phiên, phản hồi, chuyển trang chọn cỡ và tìm tự nhiên. Playwright Chrome 360/768/1280 đạt 3/3, chặn đọc hoặc gửi đánh giá chéo phiên. Đã rà ảnh và chỉnh nút. |
| P10-07 | Prompt injection, relevance and budget evaluation | C | 01–06 | T35/T39 + section 8.5 | DONE | Người dùng xác nhận duyệt, không cung cấp tỷ lệ thủ công. T35/T39 kiểm tra 41 câu và 84 thẻ, rollback hết hàng, 45 mẫu NL, 94 truy vấn và tải 10k. Xem docs/testing/P10.md. |
| P11-01 | Python OCR image/PDF preprocess/extract, private API | C | P00 | sanitized fixtures | DONE | FastAPI riêng tư và Tesseract, ảnh/PDF, giới hạn dung lượng/trang, tiền xử lý và nhóm dòng có box. Docker 6/6. 30 mẫu tổng hợp vie đạt 180/180 trường, 58/60 dòng cấu trúc, 0/60 nguyên văn. Xem docs/testing/P11.md. |
| P11-02 | Node OCR job queue/storage/extraction schema | C | 01,P10 | retry and status | DONE | Migrations 084–085, API và queue BullMQ, 3 lần thử, quyền theo tài khoản, giới hạn tệp, thời hạn và bản xem PNG. check-ocr.js tạo 2 job thật, phát hiện trùng và idempotency. ocr-retry.js đạt, production từ chối thiếu scanner. |
| P11-03 | Match supplier/ingredient, unit normalize, total/duplicate validation | A+C | 02,P06 | mismatch detected | DONE | Đối sánh chính xác mã hoặc tên đã chuẩn hóa, kiểm tra lượng, đơn vị, quy đổi, SHA và hóa đơn theo nhà cung cấp. ocr-validation.js phát hiện 100/100 sai tổng, kiểm tra kg và hộp có/không có quy đổi. |
| P11-04 | OCR review UI editable fields/source image | B | 03 | confirm draft only | DONE | UI đối chiếu ảnh PNG, chọn dòng và vùng, chỉnh thông tin, cảnh báo trùng và chặn sai tổng. Sửa CSP blob cho ảnh. Chrome 3/3 đạt, kiểm tra naturalWidth. |
| P11-05 | OCR draft-to-PO/receipt integration | A | 03 | no stock until receive | DONE | Xác nhận có khóa phiên bản, idempotency và quyền mua hàng, tạo PO DRAFT giá trước thuế. T36 ocr-confirm.js MySQL rollback chặn người khác, thiếu quyền, xác nhận lặp, số hóa đơn trùng. Tồn không đổi. |
| P11-06 | Business assistant report tools scoped/read-only | A+C | P09,P10 | known numeric answers | DONE | Trợ lý chỉ đọc, kiểm quyền ai.business và report.read, giới hạn 90 ngày, hiển thị nguồn và đơn vị. T37 36 câu với 51 số khớp service báo cáo, từ chối 4 câu lệnh sai. Chờ nối dữ liệu dự báo P12. |
| P11-07 | Business chat UI cited report/filter/drill-down | B+C | 06 | role access | DONE | UI Hỏi báo cáo có kỳ, KPI, biểu đồ, nguồn kèm giờ UTC+7, liên kết mở đúng bộ lọc và quyền xuất riêng. Chrome đạt 3/3, đã xem ảnh ba cỡ. |
| P11-08 | OCR dataset/assistant evaluation & PII security | C | 01–07 | T36–37, metrics | DONE | 30 hóa đơn tổng hợp, CER 1,41%, WER 13,15%, dòng cấu trúc 58/60. T36 100/100 sai tổng, không đổi tồn. T37 36 câu, 51 giá trị khớp, chặn thu ngân và khách. Xem giới hạn ở docs/testing/P11.md. |
| P12-01 | Dataset export per variant/date, stockout/holiday flags | A | P09 | anonymized and no leakage | DONE | Xuất 112 ngày đến hết hôm qua UTC+7, chỉ mã biến thể và dữ liệu ngày. Theo dõi hết hàng, lịch và ca mở. T38 kiểm tra 55 biến thể, ngày thiếu, ngày hết, không PII và chặn ngày tương lai. |
| P12-02 | Python baseline/seasonal rolling backtest | C | 01 | MAE/RMSE/WAPE | DONE | Dùng giá trị cuối, trung bình 7 quan sát và chu kỳ tuần. 3 pytest kiểm tra chia theo thời gian, bỏ ngày thiếu, MAE/RMSE/WAPE và mẫu số 0. |
| P12-03 | Train optional ML model, compare/choose fallback | C | 02 | actual baseline comparison | DONE | So sánh Random Forest, Holt–Winters và 3 baseline trên cùng các lát thời gian. 6 pytest đạt. Chuỗi tuần tổng hợp 112 ngày chọn seasonal naive, không suy diễn độ chính xác thực tế. |
| P12-04 | Forecast job/version/metrics persistence/predict | C | 03 | reproducible artifact | DONE | Migration 088 và 089, BullMQ lưu snapshot, hash, phiên bản, chỉ số và dự báo, lịch tuần tùy bật. HTTP run #1 idempotent 55 biến thể thành công, cảnh báo thiếu dữ liệu, không tạo số cho biến thể chưa có lịch sử. |
| P12-05 | Convert forecasts to ingredient recommendation | A+C | 04,P06 | deterministic recipe calculation | DONE | Đề xuất theo công thức đang hiệu lực, hao hụt, tồn còn hạn trừ giữ chỗ và PO đã đặt chưa nhận. Kỳ 1–14, an toàn và quy cách điều chỉnh được. Test 3 nguyên liệu, làm tròn và chặn âm đạt. |
| P12-06 | Forecast dashboard actual/prediction/horizon/limitations | B | 04,05 | no auto purchase | DONE | Biểu đồ, lịch sử, kỳ dự báo, sai số và nguyên liệu. Chrome 3/3 đạt, không đặt PO. |
| P12-07 | Insufficient data and synthetic demo evaluation | C | 01–06 | T38, labels honest | DONE | T38 đạt 6 pytest, job 10 thành công trên 55 biến thể. Không công bố độ chính xác thực tế. |
| P13-01 | Regression all EDU/BR/test cases, fix bugs | A+B+C | all | T01–48 result matrix | DONE | Ma trận 48 ca, EDU-01–16 và BR-01–29. 36/36 tích hợp, 14 Vitest, Chrome 15+3, kiểm tra T40 local. Xem phạm vi dev trong docs/testing/P13.md. |
| P13-02 | Security review RBAC/CSRF/XSS/SQLi/upload/AI/secrets | A+C | 01 | no unresolved high exploitable issues | REVIEW | Đã kiểm tra T40 phòng vệ local, 19 API từ chối ẩn danh và npm audit production sạch. Còn kiểm tra image phát hành và cấu hình trên máy đích. |
| P13-03 | Load/DB EXPLAIN/ES benchmark/frontend Lighthouse | A+B | 01 | documented environment and metrics | DONE | P13.md ghi EXPLAIN, ES 50k, HTTP p95 395 ms, Lighthouse 98. Chỉ đo local. |
| P13-04 | Monitoring/alerting/structured logs/health/runbooks | A+C | P09 | alert drill | DONE | Log JSON và runbook. check.js --drill phát hiện staleBackup, unmatched và DRILL, mã 2. Chưa gửi cảnh báo ra ngoài. |
| P13-05 | Backup scripts and isolated restore drill | A | 04 | measured RPO/RTO, T41 | DONE | T41 đạt hai lần phục hồi DB và tệp. Lần cuối 31,139 giây. Mount ngoài máy và lịch thật chưa thiết lập. |
| P13-06 | Prod compose/HTTPS/staging CI/CD/releases/rollback | A | 02,04 | deploy smoke without secrets | REVIEW | HTTPS local 4/4 với Nginx non-root, dọn cert sau thử nghiệm. Còn diễn tập staging, scan và rollback. |
| P13-07 | UX/accessibility/mobile/tablet/print device UAT | B | 01 | role scenario signed off | BLOCKED | Chrome 15/15, kiểm tra PDF, Lighthouse accessibility 100 trang chủ. Chờ 4 vai trò ký và máy in thật, docs/pilot.md. |
| P13-08 | Provider acceptance/legal/privacy/merchant go-live checklist | A | P05,02 | approvals or unresolved production blocker noted | DONE | Đối chiếu checklist docs/pilot.md với hợp đồng payOS offline. Ghi rõ điều kiện chặn merchant, pháp lý, kế toán và quyền riêng tư. |
| P13-09 | Docs OpenAPI, ERD, admin/operator user guide and demo script | C | all | matching implementation | DONE | OpenAPI 224 thao tác, kiểm tra đồng bộ Express và SwaggerParser đạt. ERD từ MySQL 089, hướng dẫn và demo trong docs/operator.md. Một số body chỉ mô tả ở mức object. |
| P13-10 | Pilot release and feedback triage | A+B+C | 01–09 | go/no-go review, rollback available | BLOCKED | NO-GO theo docs/pilot.md. Đã kiểm tra cú pháp rollback. Chưa chạy pilot hoặc thu phản hồi ca thực. |

## Review P00 · 29/12/2026

Đạt tiêu chí kỹ thuật trên máy dev và runner Ubuntu sạch. [Lượt CI](https://github.com/dinhvietdung3003thd-a11y/nnkb_aroma_coffee/actions/runs/52479413351) cho 55de530 đã thành công. [PR #1](https://github.com/dinhvietdung3003thd-a11y/nnkb_aroma_coffee/pull/1) đã merge theo xác nhận của chủ repo. Đã đối chiếu schema, luồng UI, log và bề mặt mạng với §3, §6, §10–13. Docker dev chỉ công bố Nginx. Kiểm tra lại MySQL sau khi nâng uuid đạt. Xem BUG_TRACKER.md cho sự cố trùng tên container, cảnh báo deprecation và rủi ro còn mở. Không phát hành production. Cho phép bắt đầu P01 trên nhánh kế thừa.

## Review P01 · 29/12/2026

Đã đối chiếu T01–03, phần owner cuối của T45 và kiểm tra quyền trên backend. Socket thu hồi phiên sẽ kiểm tra khi triển khai P04. Đã chạy lint, build, OpenAPI, 6 Vitest, 1 pytest, 12 Playwright, MySQL FK, audit, HTTP và SMTP test adapter. Chưa gửi mail thật. Cần theo dõi kích thước bundle Vite và xác minh luồng giao thư trên staging. Chưa triển khai nghiệp vụ P02–13.
## Review P02 · 29/12/2026
Đạt các kiểm tra local trong docs/testing/P02.md. Chưa có phê duyệt production. Cần theo dõi cảnh báo bundle lớn và dung lượng lưu tệp. CI nhánh và review độc lập theo GitHub.
## Review P03 · 29/12/2026
Xem docs/testing/P03.md. Tìm sản phẩm, menu, Ctrl+K, worker và fallback đã chạy local. Adapter tìm kiếm các tài nguyên chưa có schema sẽ được nối theo phase tạo tài nguyên. Chưa đánh giá hybrid (P10).

## Review P07 · 30/12/2026

Đã kiểm tra BR-17–19 và BR-21. Kết quả T28–30, phân quyền HTTP, POS và CRM trong docs/testing/P07.md. P03-07 còn thiếu báo cáo P09.

## Review P08 · 30/12/2026

Đã đối chiếu T31–32, T46, BR-20, BR-22–24. Xem docs/testing/P08.md cho kiểm tra phạm vi guest, checkout đồng thời và lịch đặt bàn. Kết quả cho môi trường dev.

## Review P09

T33/T34/T44 đạt. ESLint, 11 Vitest, pytest, build và 12/12 Chrome đạt. Xem docs/testing/P09.md. CI #9 của P08 đã xanh.

## Review P10

P09 CI đã xanh sau đồng bộ trạng thái ca. P10 ESLint, 11 Vitest, build, 3 pytest, 3 Chrome, MySQL, ONNX và Elasticsearch đạt các ca tự động. Người dùng đã duyệt AI-01. Chưa có số điểm thủ công cụ thể hoặc hiệu năng staging.

## Review P11

CI #11 P10 đã xanh. Đạt 11 Vitest, ESLint, Vite, 8 pytest trong Docker (1 test trọng số E5 bỏ qua trong container, chạy riêng trên host), Chrome 6/6, kiểm tra T36–37. Xem docs/testing/P11.md. Chưa có ClamAV thật. Dự báo nối trong P12.

## Review P12

CI #12 của P11 đạt. P12 đạt ESLint, 11 Vitest, build, 11 pytest trên host (4 bỏ qua), Chrome 3/3, MySQL và job thật. Xem docs/testing/P12.md.

## Review P13

Mốc trước kiểm toán, 120/124 DONE. Hồi quy 36/36, độ phủ lõi 89,60% dòng và 90,97% nhánh. P13-02 và P13-06 đang review. P13-07 và P13-10 bị chặn. Đã qua 14 Vitest, ESLint, Chrome 15/15, HTTPS 4/4, T41–43. Lần chạy lại sau build có p95 222 ms, kiểm tra tồn và tiền đạt. Chi tiết trong docs/testing/P13.md và docs/pilot.md. Không mở bán thật.

## Audit sau P13 · 31/12/2026

- P02-04 · Bổ sung sao chép công thức sang DRAFT. audit-copy trên MySQL đạt, không sao chép tồn.
- P12-05 · Giới hạn đơn nhập theo ETA trong kỳ mua. audit-inbound đạt 4 mốc thời gian.
- P06-05 · Seed 3 nhà cung cấp dev, đã đếm đúng 3 sau migration mới.
- M06 / P04-06 · RESERVED và WAITING_PAYMENT theo dữ liệu đặt bàn, bill. audit-floor xác nhận 409 đến khi ghi nhận ARRIVED.
- P04-03 · Báo giá cộng dồn nguyên liệu chung. audit-floor xác nhận từng size đủ nhưng gộp bị từ chối 422.
- §11 / P09 · 5 API vận hành và giao diện chủ quán. Chrome 3/3, kiểm tra phiên bản cũ, replay và worker reindex. P08/09 chạy lại 9/9 sau sửa bộ chọn.

- P02-07/10 · Chrome nhập, commit, tìm, xuất và đọc lại XLSX, CSV, JSON, XML. Kiểm tên, giá, mã và trạng thái.
- P13-01 · Đối chiếu lại 124 task, 22 module và EDU trong [FINAL_AUDIT.md](FINAL_AUDIT.md). Mốc 120 DONE trước đây chưa phản ánh đầy đủ acceptance criteria. Đã chạy 39/39 script Node trên DB mới, 10/10 script stack ES, pytest Docker 14 đạt và 1 bỏ qua.
- P13-04 · Drill có tín hiệu DRILL, staleBackup và unmatched trên dev. Chưa xác minh kênh ngoài máy hoặc dashboard giám sát.
- P13-05 · Khôi phục biệt lập đạt, 39 hóa đơn, 36,5 giây. Chưa kiểm sao lưu ngoài máy.
- P13-06 REVIEW · Smoke HTTPS bản mới, chuyển image cũ và quay về bản mới đạt 12/12. Không hạ schema, chưa staging.
- P13-09 · Đồng bộ OpenAPI 229 operation và bổ sung hướng dẫn cho chủ quán. Còn schema body chung.
- Giữ P13-02 REVIEW và P13-07/10 BLOCKED. Chưa đủ điều kiện phát hành.
- P13-03 · k6 50 VU đọc menu, p95 lúc máy bận 817,83 ms, đo riêng trước/sau gộp truy vấn 388,73/122,8 ms. Cả ba đợt có 150 phản hồi hợp lệ. Vitest 16/16 đạt.
- P02-11 · Thêm kiểm tra Alt+E/D/H/I/X/C, chặn bật form trong ô nhập và ổn định bộ chọn JSON. Chi tiết chạy lại trong FINAL_AUDIT.
- Kiểm tra cuối · Sản phẩm và menu đạt 6/6 sau sửa. Vận hành và chuyển tệp đạt 6/6. Tổng hợp 60 tổ hợp Chrome có lượt đạt qua nhiều lần chạy. ESLint, OpenAPI và git diff --check đạt.
