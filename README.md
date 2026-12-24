# Cái Tiệm Sữa

> “làm ở nhà, ngon thiệt nè.”

Ứng dụng quản lý bán hàng cuối ngày, chuẩn bị món, kho, công thức, giá vốn và
tài chính cho Cái Tiệm Sữa. Hệ thống hỗ trợ nhiều dòng kinh doanh; hiện tại gồm
Sữa Tuyết, Sữa tươi và Đồ ăn sáng.

## Nguồn dữ liệu production

Nguồn chính thức là MongoDB Atlas được cấu hình bằng `mongodb+srv` trong
`.env.local`, database `snowmilk`. Database local chỉ dùng để phát triển hoặc
restore thử migration; tuyệt đối không dùng số liệu local làm baseline
production.

Baseline đã đối soát ngày 12/08/2026:

- 20 ngày bán, từ 22/07/2026 đến 11/08/2026.
- Tổng doanh thu 110.501.000đ.
- Sữa Tuyết 108.501.000đ; Sữa tươi 2.000.000đ và 100 chai.
- Tiền mặt 70.030.000đ; chuyển khoản 40.471.000đ; chênh lệch 0đ.
- 2.893 ly Sữa Tuyết là số lượng ước tính, không phải dòng SKU thực tế.

## Yêu cầu

- Bun 1.1+.
- MongoDB Atlas cho production; MongoDB Community chỉ cần khi phát triển local.
- MongoDB Database Tools (`mongodump`, `mongorestore`) nếu dùng backup/restore.

## Cài đặt bằng Bun

```bash
bun install
cp .env.example .env.local
bun run dev
```

Mở [http://localhost:3001](http://localhost:3001). Với môi trường production
hoặc khi cần đọc baseline thật, giữ nguyên cấu hình Atlas trong `.env.local`:

```env
MONGODB_USERNAME=your_username
MONGODB_PASSWORD=your_password
MONGODB_URI=mongodb+srv://your-cluster.mongodb.net
MONGODB_DB_NAME=snowmilk
```

Chỉ khi chủ động phát triển trên database local mới dùng:

```env
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB_NAME=snowmilk
```

Không thêm tiền tố `NEXT_PUBLIC_` vào các biến trên vì đây là thông tin chỉ
dành cho server. Có thể tiếp tục dùng URI đầy đủ có sẵn credentials để tương
thích cấu hình cũ; khi username/password được khai báo riêng, hai giá trị riêng
này sẽ được ưu tiên.

`MONGODB_DB_NAME` luôn nên được khai báo rõ ở production. Nếu bỏ trống,
ứng dụng dùng `snowmilk`; điều này tránh vô tình ghi dữ liệu vào database mặc
định `test` của MongoDB.

MongoDB local được lưu trong `.mongodb/` của dự án. Kiểm tra hoặc dừng tiến trình:

```bash
bun run db:status
bun run db:stop
```

## Tên collection MongoDB

Thông tin cửa hàng và điểm bán dùng `organizations` và `locations`.
Với database còn tên `v2_*`, xem [hướng dẫn đổi tên và dọn collection trống](docs/database-design.md)
trước khi triển khai. Phiên bản API vẫn giữ nguyên.

## Nâng cấp v2 an toàn

Dry-run mặc định chỉ đọc Atlas và in nhận diện target đã che credential:

```bash
bun run migrate:v2 --catalog-map=config/v2-catalog-map.online-snowmilk.json
```

Không chạy `--apply` trước khi hoàn tất backup/restore thử, đối soát báo cáo,
đối soát tại cutover và maintenance window. Apply yêu cầu đồng thời
target Atlas `snowmilk`, confirmation token và checksum mới nhất của chính
dry-run đó. Xem [docs/v2-rollout.md](docs/v2-rollout.md).

## Phạm vi truy cập

Ứng dụng mở trực tiếp các trang và API quản trị. Bất kỳ ai truy cập được máy chủ
đều có thể xem và sửa dữ liệu, gồm sổ cá nhân, đơn hàng và hội thoại Zalo.
Chỉ chia sẻ địa chỉ quản trị trong phạm vi tin cậy.

`V2_OPERATIONS_ENABLED` mặc định là `disabled`. Bật sau khi migration và đối soát
dữ liệu v2. Cả hai chế độ đều dùng danh sách thu nhập tại `/income`.

## Phân tích và import Excel

Workbook nguồn nằm tại `data/source.xlsx`.

```bash
bun run analyze:excel
bun run import:excel -- --dry-run
bun run import:excel
```

- `analyze:excel` tạo `docs/excel-profile.json`.
- `--dry-run` không ghi MongoDB.
- Import chính thức dùng upsert theo code/legacyId và tạo import log.
- Có thể chỉ định file khác: `bun run import:excel -- --file=/duong/dan/file.xlsx --dry-run`.

Trong giao diện, route `/import` hỗ trợ upload, preview, validate và xác nhận import.

## Kiểm tra dự án

```bash
bun run lint
bun run typecheck
bun run build
```

## Hiệu năng truy vấn

Đo hiệu năng truy vấn và kiểm tra/thêm index bằng `bun run db:profile`,
`bun run db:indexes` (dry-run) và `bun run db:indexes --apply`.
Xem kết quả đo và cách kiểm thử tại [docs/database-performance.md](docs/database-performance.md).

## Backup và restore

```bash
bun run db:backup
bun run db:restore -- --from=backups/2026-07-23T12-00-00-000Z
```

Restore dùng `--drop`, vì vậy collection đích sẽ được thay bằng dữ liệu trong backup đã chọn.
Backup và restore chỉ thao tác database được khai báo trong `MONGODB_DB_NAME`.

## Cấu trúc chính

```text
app/                    App Router pages và Route Handlers
components/             layout, provider, bảng/form dùng chung
hooks/                  client data hooks
lib/
  calculations/         công thức cost và bán hàng
  excel/                reader, mapper, chuẩn hóa cell
  validators/           Zod schemas
models/                 Mongoose models
services/               data access/import services
scripts/                analyze, import, backup, restore
data/source.xlsx        workbook nguồn
docs/                   phân tích, schema, business rules, đối chiếu
```

## Các route

- `/dashboard`
- `/income` (đường dẫn cũ `/sales` tự chuyển sang đây)
- `/reports` chuyển về `/dashboard`
- `/purchases`
- `/expenses`
- `/products` — công thức, giá vốn, giá bán, nhóm, ảnh và menu online.
- `/zalo` — hộp thư và cấu hình Zalo Bot.
- `/ingredients`
- `/equipment` và `/finance` chuyển về `/expenses`
- `/import`
- `/storefront/orders` — đơn hàng đặt qua app, bill chuyển khoản và trạng thái giao hàng.
- `/storefront/products` chuyển về `/products`.
- `/storefront/settings` — thông tin shop, ảnh QR chuyển khoản và phí giao hàng.

## Bán thành phẩm

Trong **Danh mục hàng hóa → Bán thành phẩm**, chọn **Thêm bán thành phẩm**.
Nhập nguyên liệu cho một mẻ và chọn đơn vị sau nấu. Có thể để trống
**Sản lượng sau nấu** để hệ thống ước tính từ các nguyên liệu cùng đơn vị
đo. Ví dụ, 3 lít sữa, 100 ml kem và 225 g đường cho sản lượng ước tính
3.100 ml. Hệ thống vẫn tính tiền đường. Ước tính này chưa tính hao hụt
khi nấu hoặc thay đổi thể tích do hòa tan. Nếu chưa quy đổi được, bạn vẫn
lưu được công thức và xem giá vốn cả mẻ.

Khi biết sản lượng thực thu, nhập số đo để tính lại giá vốn. Ví dụ, một mẻ
sữa nền tốn 84.000 ₫ và thu được 2.800 ml sẽ có giá vốn 30 ₫/ml.
Mỗi ly dùng 350 ml sữa nền sẽ tốn 10.500 ₫ cho phần này.

Trong **Sản phẩm → Thành phần công thức**, chọn tên hoặc mã như `BTP001`
rồi nhập lượng dùng cho một phần. Có thể tạo bán thành phẩm ngay ở cuối
danh sách chọn. Chỉ thêm các nguyên liệu dùng riêng cho ly để tránh tính
hai lần những nguyên liệu đã có trong mẻ.

Khi sửa công thức mẻ hoặc thay đổi giá vốn bình quân của nguyên liệu qua
phiếu nhập, hệ thống tính lại giá vốn các sản phẩm liên quan. Nếu có cảnh
báo thiếu giá, hãy kiểm tra phiếu nhập của nguyên liệu đó.

## Quản trị cửa hàng online trên web

**Đơn online**, **Zalo Bot** và **Sản phẩm** là các mục trên menu chính.
Thông tin shop và QR nằm trong **Cài đặt**. Đơn online vẫn lưu trong
`storefront_orders` và không tự cộng vào doanh thu.

Trong **Sản phẩm**, gõ tên nhóm mới hoặc chọn nhóm đã có. Nếu để trống
**Phân loại trên menu**, app dùng nhóm sản phẩm. Món mới và bản sao mặc định
ẩn trên app. Chọn **Đang bán online** để hiển thị. Tắt **Đang bán** sẽ ẩn món
ngay cả khi đã bật bán online. Chọn **Tạm hết món** nếu muốn khách thấy món
nhưng không thể đặt.

Có thể chọn **Thiết lập công thức sau** khi chưa có giá vốn. Khi có đủ dữ liệu,
bấm **Sửa**, bỏ chọn mục này rồi chọn thành phần công thức và bao bì.
Topping tùy chọn trên app có giá cộng thêm riêng, tách biệt với nguyên liệu
trong công thức.

Thiết lập một lần trên server có cấu hình MongoDB đúng của tiệm:

```sh
bun --env-file=.env.local scripts/setup-online-admin.ts
```

Script chuẩn bị tổ chức và điểm bán nếu còn thiếu, rồi lưu `STOREFRONT_STORE_ID`
và `STOREFRONT_ORGANIZATION_ID` vào `.env.local`. Khởi động lại server để áp dụng.
API v2 chọn điểm bán mặc định đang hoạt động của tổ chức đã cấu hình. Có thể
chọn điểm bán khác cùng tổ chức bằng header `x-location-id`.

### Hợp nhất danh mục trên database cũ

Chạy `bun run db:merge-products` để xem số món dự kiến nhập và ghép theo tên.
Script dừng khi có nhiều kết quả trùng tên, khác cửa hàng, chênh giá hoặc
xung đột trạng thái bán. Khi chuyển đổi, tạm dừng chỉnh sửa món, sao lưu và
chạy `bun run db:merge-products --apply`. Có thể thêm `--import-only=5` để
chỉ thực hiện nếu đúng 5 món được nhập riêng và không ghép món nào.

`products` là nguồn dữ liệu duy nhất. Script giữ menu cũ tại
`storefront_products_before_merge` và tạo view chỉ đọc `storefront_products`
cho app đặt món. Sau khi chuyển, dùng trang **Sản phẩm** của bản web mới
để chỉnh sửa. Chạy lại script trên database đã chuyển sẽ không nhập lại dữ liệu.

### Chi phí

Phiếu nhập hàng được lưu riêng trong `purchases`. Chi phí và cơ sở vật chất dùng chung `expenses`,
phân loại qua `financeSourceId`. Khi nâng cấp từ bản cũ, xem [hướng dẫn chuyển tài sản](docs/database-design.md#expenses).
Các lịch chi phí cố định đã có vẫn ghi khoản chi hằng tháng ở trạng thái **Chưa thanh toán**.

Đặt `CRON_SECRET` trong môi trường Production trước khi deploy Vercel. Lịch
trong `vercel.json` chạy hằng ngày theo giờ Việt Nam kể cả khi trang đang đóng.
Lịch sẽ ghi bù các kỳ đến hạn nếu lần chạy trước bị bỏ lỡ.

### Xử lý đơn và hình ảnh

Ảnh upload nhận JPG/PNG/WebP tối đa 1,4 MB; bấm **Lưu** sau khi chọn ảnh.
Xóa món yêu cầu phiên bản mới nhất để tránh xóa từ danh sách cũ sau khi món được sửa. Các đơn đã đặt giữ nguyên tên, giá và topping kể cả khi món bị xóa.
Đơn được lọc trên server theo số điện thoại/trạng thái, phân trang 50 đơn,
tự cập nhật 15 giây; phải có lý do khi hủy đơn.
Đơn COD hiển thị rõ số tiền cần thu khi giao; đơn chuyển khoản có phần xem bill
và xác nhận tiền. Chưa có QR vẫn nhận COD, còn đơn chuyển khoản cần QR hợp lệ.

## Quy tắc quan trọng

- Một product–size là một product riêng.
- **Thu nhập** (`/income`) nhận nhiều khoản trong ngày. Mỗi khoản có ngày, loại, tiền mặt và chuyển khoản.
  Dùng **Thêm loại** ở cuối danh sách để tạo và chọn ngay loại mới.
  Bán sữa và Tiền share mặt bằng buổi chiều thuộc tiệm. Lương Eboost thuộc cá nhân.
- Tổng quan cộng tiền mặt và chuyển khoản của tất cả các dòng trong kỳ trong `revenueentries`.
  Số dư tiền bán sữa và gợi ý rút vốn chỉ tính loại Bán sữa.
- Khi chuyển DB cũ, chạy `bun scripts/migrate-revenue.ts --salary=transfer` để xem trước và thêm `--apply` để ghi.
  Dùng `--salary=cash` nếu lương Eboost đã nhận bằng tiền mặt. Script giữ nguyên `sales` và `revenues`,
  giữ mã giao dịch và bỏ qua các mã đã chuyển. Nếu có khoản thu cũ khác cần xác định loại, script dừng trước khi ghi.
- VND luôn là integer; số lượng/cost rate dùng Decimal128. Thiếu cost phải hiển
  thị thiếu dữ liệu, không mặc định thành 0 để tạo lợi nhuận giả.
- Không quản lý tồn kho, kiểm kho, lô kho hay giới hạn số lượng còn bán online.
  Số lượng nhập hàng, quy cách và tính giá vốn vẫn được lưu đầy đủ.
- Import giữ `sourceSheet`, `sourceRow`, `legacyId` cho danh mục/nhập hàng; doanh thu từ Excel được gom theo ngày vào loại Bán sữa. Ngày đã có khoản Bán sữa sẽ được bỏ qua.
- Số lượng mua và công thức được tự quy đổi về cùng đơn vị cost trước khi
  cộng hoặc tính giá vốn; đổi `gram` ↔ `kg` sẽ chuẩn hóa lịch sử mua và tính
  lại sản phẩm liên quan. Xem `docs/excel-analysis.md` và
  `docs/data-verification.md`.

## Zalo Bot webhook

Endpoint production: `POST https://cms.caitiemsua.com/api/zalo/webhook`.
Webhook thật gửi trực tiếp `{ event_name, message }`; không bọc trong `result`
như dữ liệu polling. Bộ nhận hỗ trợ cả hai dạng và chuẩn hóa `photo_url`.
Cấu hình `ZALO_BOT_TOKEN` và `ZALO_WEBHOOK_SECRET` (khóa riêng 8–256 ký tự)
trên server, và `ZALO_WEBHOOK_URL` bằng URL trên. Không dùng tiền tố
`NEXT_PUBLIC_` cho token/secret. Khi dùng Vercel, đặt biến ở Production rồi deploy.

Endpoint xác thực header `X-Bot-Api-Secret-Token` và lưu tin khách gửi vào
collection `zalo_bot_messages` trong database hiện có. Bản ghi có mã bot, mã
hội thoại, người gửi, nội dung/media và thời gian; retry cùng tin nhắn không
tạo bản ghi trùng. Không trả 2xx cho tin nhắn nếu chưa lưu được vào MongoDB.
Mở `/zalo` để xem lịch sử theo từng khách, tải tin cũ hơn và trả lời thủ công.
Các thao tác ghi của Zalo và cửa hàng online kiểm tra origin của trình duyệt.

Mở `/zalo/settings` để bật/tắt bot, sửa lời chào, menu số, từ khóa, câu trả lời
và thử nội dung ngay trên màn hình. Mặc định bot dùng menu số + từ khóa với
ba mục: menu/đặt món, giao hàng/thanh toán và gặp nhân viên. Không dùng AI hay
DeepSeek cho các quy tắc này. Thay đổi chỉ áp dụng cho tin mới, không nhắn lại
khách cũ. Bot chỉ tự trả lời hội thoại PRIVATE, bỏ qua tin của bot và tin cũ
hơn 15 phút. Khách chọn gặp nhân viên hoặc nhân viên gửi thủ công thì bot
tạm dừng cho khách đó đến khi được bật lại.

Mỗi quy tắc có thể đính kèm một ảnh JPG/PNG/WebP tối đa 2 MB. Trong quy tắc
"Xem menu & đặt món", chọn **Thêm ảnh trả lời**, tải ảnh menu, sửa lời nhắn
kèm ảnh rồi **Lưu cấu hình**. Khi khách nhập số hoặc từ khóa phù hợp, bot
dùng `sendPhoto` để gửi ảnh trực tiếp cùng caption; có thể để caption trống.
Ảnh được kiểm tra định dạng/pixel, xoay đúng hướng, loại metadata và lưu thành
JPEG công khai dưới `/api/zalo/media/<hash>` để Zalo tải được. Thay ảnh tạo URL
mới, giữ ảnh cũ trong lịch sử, và không tự gửi tin cho các khách đã chat trước đó.

Ảnh menu ban đầu được lưu nguyên bản tại `src/assets/zalo/menu-v1.png`,
được phục vụ công khai ở `/images/zalo/menu-v1.png` qua route tĩnh.
Quy tắc mặc định "Xem menu & đặt món" dùng ảnh này. Khi thay ảnh trong mã
nguồn, dùng tên phiên bản mới để các cuộc trò chuyện cũ vẫn xem đúng ảnh.

Tin gửi đi được lưu trước khi gọi Zalo, có trạng thái đang gửi/đã gửi/thất
bại/chưa rõ kết quả. Webhook trùng và thao tác gửi lại cùng mã không tạo tin
trùng. Khi mất phản hồi từ Zalo, hệ thống giữ trạng thái chưa rõ kết quả và
không tự gửi lại. Không có API tải toàn bộ lịch sử cũ chưa lưu hoặc bảo đảm
thu thập tin được gửi trực tiếp từ một hệ thống khác.

Kiểm tra cấu hình và đăng ký sau khi endpoint đã deploy (script không in secret):

```sh
bun --env-file=.env.local scripts/zalo-webhook.ts info
bun --env-file=.env.local scripts/zalo-webhook.ts set
bun --env-file=.env.local scripts/zalo-webhook.ts test
bun test lib/zalo/webhook.test.ts
```

`set` kiểm tra endpoint và secret trước khi đổi URL trên Zalo, sau đó yêu cầu
kết quả xác minh thành công. Request kiểm tra không ghi tin nhắn giả vào DB.

Các kiểm tra tự động dùng Zalo giả lập. Integration test tự chạy MongoDB
tạm trên localhost và dọn thư mục sau khi kết thúc; không dùng database app:

```sh
bun run test:zalo
bun run test:zalo-store
bun run test:zalo-ui
bun scripts/preview-zalo-ui.ts
```

Bản xem thử ở `http://127.0.0.1:3013/zalo` chỉ dùng dữ liệu giả lập trong bộ
nhớ, không kết nối MongoDB và không gửi tin Zalo thật.

## Nhập hàng từ ảnh bill

Bạn có thể sao chép ảnh bill rồi vào **Nhập hàng** và bấm **Dán ảnh** hoặc nhấn **Ctrl+V** (Mac dùng **⌘V**) ngoài ô nhập liệu. Nút **Dán ảnh** có thể yêu cầu quyền đọc bộ nhớ tạm. Phím tắt vẫn dùng được nếu trình duyệt không cấp quyền cho nút này.

Trên web, vào **Nhập hàng → Nhập từ ảnh bill**, chọn ảnh JPG, PNG hoặc WebP tối đa 15 MB. Kiểm tra ngày, nguồn tiền, các dòng hàng rồi bấm **Nhập … dòng hàng** để lưu cả bill. Mặc định dùng tiền bán hàng. Các dòng chưa khớp danh mục sẽ tạo hàng mới khi lưu. Bấm **Sửa** để đổi sang hàng đã có hoặc chỉnh quy cách, số lượng và thành tiền.

Web đọc ảnh bằng Tesseract tiếng Việt ngay trên trình duyệt, phù hợp với bill in có cột số lượng và thành tiền. Cần HTTPS hoặc localhost để tính SHA-256 trên tệp gốc và phát hiện tải lại cùng ảnh. Chạy `bun run dev` hoặc `bun run build` để chuẩn bị tài nguyên OCR từ `node_modules` vào `public/receipt-ocr`. Không cần khóa API để đọc tại chỗ. Khi máy chủ có `DEEPSEEK_API_KEY`, web có thêm lựa chọn gửi ảnh và danh mục đến DeepSeek để đọc lại sau khi người dùng xác nhận.

Mobile gọi `POST /api/purchases/scan` với `{ imageBase64 }` (JPEG, tối đa 4 triệu ký tự base64). Server đọc danh mục thật, gọi DeepSeek `deepseek-flash` với ảnh và JSON output, kiểm tra kết quả và trả bản nháp. Các trường không đọc được giữ `null`; ngày không hợp lệ không tự đổi thành hôm nay. Ảnh chỉ dùng cho yêu cầu đọc, không lưu ảnh trong MongoDB. API có giới hạn 6 lần/phút và 30 lần/giờ toàn máy chủ để giới hạn chi phí.

`POST /api/purchases/import-receipt` nhận `{ receiptId, lines }`, `lines` theo validator phiếu nhập hiện có. Lưu cả bill và cập nhật danh mục/giá vốn trong một transaction; lỗi hoàn tác tất cả. Dấu vân tay tệp ảnh là idempotency key: gửi lại dữ liệu giống nhau trả các ID đã lưu; dữ liệu khác với ảnh đã lưu trả 409. Hai dòng tạo cùng hàng mới/quy cách tái sử dụng một hàng trong danh mục. Dấu vân tay chỉ nhận diện cùng ảnh; chụp lại bill bằng ảnh khác cần người dùng kiểm tra lịch sử.

Cấu hình trên máy chủ (không đưa vào biến NEXT_PUBLIC_/EXPO_PUBLIC_):

```env
DEEPSEEK_API_KEY=
DEEPSEEK_RECEIPT_MODEL=deepseek-flash
```

Khi dùng Vercel, đặt các biến này trên project API và deploy các route mới. Giá trị model phải là API ID `deepseek-flash` (không kèm dấu nháy), không dùng tên hiển thị `DeepSeek-V4.1-Flash`. Sau khi sửa biến môi trường, redeploy để API nhận giá trị mới. Server kiểm tra model trước khi dùng hạn mức đọc bill; lỗi cấu hình hoặc lỗi dịch vụ được báo riêng, không yêu cầu người dùng chụp ảnh rõ hơn. MongoDB cần Atlas hoặc replica set. Mobile lưu bill ở ngày Việt Nam `YYYY-MM-DDT12:00:00+07:00`. Không nhập thử giao dịch vào DB production.

Test transaction dùng MongoDB replica set tạm, bind `127.0.0.1:27029`, tên replica set `receipt-test`; test chỉ cho phép URI localhost này và tự tạo/xóa DB `snowmilk_receipt_test_<uuid>`:

```sh
RECEIPT_TEST_MONGODB_URI='mongodb://127.0.0.1:27029/?replicaSet=receipt-test' bun test services/receipt-import.integration.test.ts
bun test lib/receipt.test.ts lib/receipt-draft.test.ts lib/validators/resources.test.ts lib/vietnam-date.test.ts
```
