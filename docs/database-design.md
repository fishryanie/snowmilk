# Thiết kế MongoDB

Thông tin cửa hàng nằm trong `organizations` và điểm bán trong `locations`.
`STOREFRONT_ORGANIZATION_ID` và `locations.organizationId` cùng tham chiếu
`organizations._id`. Đổi tên collection giữ nguyên các mã này.

Các model của API `/api/v2` dùng tên nghiệp vụ trong
[`lib/operation-collections.ts`](../lib/operation-collections.ts).
Khi `V2_OPERATIONS_ENABLED` tắt, việc nạp model không tự tạo collection hoặc
chỉ mục. `catalog_recipes` và `sales_revenue_entries` dành cho công thức có
phiên bản và bút toán chốt ngày. Chúng tách biệt với nguồn công thức cũ
`recipes` và sổ thu hiện tại `revenueentries`.

### Dọn collection trên database chưa bật module vận hành

Dùng `bun scripts/cleanup-collections.ts` để xem trước. Dừng các tiến trình
dùng tên cũ trước khi chạy với `--apply --confirm=snowmilk`. Lệnh sao lưu
bản ghi, chỉ mục và tùy chọn của các collection liên quan thành từng tệp BSON
trong `backups/collections-*`. Lệnh đổi tên `v2_organizations` và `v2_locations`
và chỉ xóa các collection trống trong danh sách cho phép. Nếu trùng tên đích
hoặc có dữ liệu trong nhóm dự kiến xóa, lệnh dừng. Các thao tác thực hiện
từng collection, có thể chạy lại sau khi xử lý xung đột. Khi cần khôi phục,
đọc từng tệp bằng `BSON.deserialize` để lấy `records`, `indexes` và `options`.

## Mô hình vận hành được chuẩn hóa

Hàng mua được lưu trong `ingredients`. Mỗi sản phẩm lưu định lượng nguyên liệu,
topping và bao bì cho một phần. Máy chủ quy đổi đơn vị theo đơn giá của từng
nguyên liệu và lưu thành tiền tại thời điểm cập nhật sản phẩm.

## Collections

### `products`

Một document cho mỗi biến thể sản phẩm–size vì workbook có mã độc lập (`M-OREO`, `L-OREO`) và giá bán/cost khác nhau.

Sản phẩm mới dùng `productMode=composed`. Mỗi dòng `ingredientItems[]` lưu
`ingredientId`, `quantity`, `unit`, `unitCost`, `costUnit` và `amount`. Phần
`extraCost` là chi phí khác cho một phần. Các trường
`toppingIngredientId`, `sizeId`, `recipeId` chỉ còn để đọc dữ liệu legacy. Mỗi
size vẫn là một document/SKU riêng vì có mã, lượng sữa và giá bán khác nhau.

### `productsizes`

Ánh xạ trực tiếp sheet `Size`: `code`, `name`, `milkMl`, `cupSetName`, `sellingPrice`, `isActive`. Sản phẩm bắt buộc chọn một `sizeId`; giá bán và lượng sữa không được client tự nhập.

### `ingredients`

Ánh xạ sheet `Hàng hóa`: `code`, `name`, `category`, `purchaseUnit`, `packageQuantity`, `costUnit`, `referencePackagePrice`, `averageUnitCost`, `isActive`, `note`.

### `purchases`

Ánh xạ sheet `Nhập hàng`: client gửi ngày, `ingredientId`, số gói, tổng tiền thực trả, `fundingSource`, nhà cung cấp và ghi chú. Với hàng hóa sữa tươi tính theo lít, phiếu nhập còn lưu số lít thuê/tự tiệt trùng, đơn giá, bên nhận, chi phí dịch vụ, `inventoryCostAmount`, `landedUnitCost` và liên kết `sterilizationExpenseId`. `fundingSource` nhận `sales_revenue`, `owner_capital`, `loan` hoặc `other`; dữ liệu cũ và dữ liệu nhập từ Excel mặc định là `owner_capital`. API chụp tên/mã/nhóm/quy cách từ `ingredients`, tự tính lượng quy đổi và giá thực tế mỗi gói, rồi tính lại `ingredients.averageUnitCost` từ giá trị tồn kho đã gồm chi phí tiệt trùng.

### `revenueentries`

Mỗi khoản thu lưu ngày theo giờ Việt Nam, nguồn thu, phạm vi, tiền mặt và chuyển khoản. Lịch cộng các khoản theo ngày và nguồn đã lọc.

API `/api/sales` hiện đọc và ghi `revenueentries`. Bản ứng dụng cũ có thể
vẫn ghi vào `sales`. Trước khi ngừng dùng sổ cũ, kiểm tra các máy chủ đang
nhận yêu cầu, đối chiếu theo `_id`, ngày Việt Nam, tiền mặt và chuyển khoản.
Không cộng trực tiếp cả hai sổ vì các khoản đã chuyển giữ nguyên `_id`.

### Nguồn thu và nhóm chi

`financesources` lưu mã nguồn, tên, chiều giao dịch (`income` hoặc `expense`) và phạm vi (`business` hoặc `personal`). Mỗi tên sau khi chuẩn hóa là duy nhất trong cùng chiều giao dịch. Máy chủ kiểm tra chiều và lấy phạm vi từ nguồn khi ghi. Các nguồn cá nhân và kinh doanh đều xuất hiện trong sổ và biểu đồ.

Trên dashboard, chọn nguồn thu làm mốc 100% cho từng nhóm chi. `PATCH /api/finance/sources` nhận `expenseId` và `incomeId`, kiểm tra hai nguồn cùng phạm vi rồi lưu `comparisonIncomeId` trên nhóm chi. Giá trị `null` chọn tổng thu trong phạm vi đó. Khi chưa có trường này, nhóm nhập hàng bán sữa dùng doanh thu tiệm sữa, các nhóm còn lại dùng tổng thu cùng phạm vi. Dashboard tính lại tỷ lệ theo kỳ đã chọn và giữ nguyên các chứng từ.

| Dữ liệu gốc | Chiều | Nguồn / nhóm |
| --- | --- | --- |
| `revenueentries` | Thu | Tiền mặt và chuyển khoản theo `financeSourceId` và `saleDate` |
| `purchases` | Chi | Nhập hàng bán sữa, theo `totalAmount` |
| `expenses` | Chi | Theo `financeSourceId`, gồm cơ sở vật chất, vận hành tiệm, chi cá nhân và nhóm tự tạo |
| `fixedexpenses` | Lịch | Sinh khoản chi mang cùng mã nhóm khi đến hạn |

`GET /api/reports/dashboard` cộng trực tiếp các chứng từ gốc. Mỗi nguồn có số khoản, số tiền và chuỗi theo ngày. Tổng chi phí tính theo ngày phát sinh. Dòng tiền tính theo ngày thực trả `paidAt`, mặc định dùng ngày phát sinh với khoản cũ đã trả. Tiệt trùng thuộc nhóm nhập hàng. Chỉ cộng tiền hàng trên phiếu và khoản dịch vụ một lần, không cộng lại `inventoryCostAmount` hay phiếu thanh toán. `fundingSource` cho biết tiền dùng để trả đến từ đâu và độc lập với nhóm chi. Tiền bán sữa lũy kế và chỉ số thu hồi vốn vẫn giới hạn trong hoạt động tiệm sữa.

Trước khi triển khai trên một cơ sở dữ liệu cũ, sao lưu bằng `bun run db:backup`, xem trước bằng `bun run db:finance-sources` và chạy `bun run db:finance-sources --apply`. Chạy lại sẽ bỏ qua bản ghi đã phân loại. Bản ghi `family` thuộc phạm vi cá nhân. Nếu từng có thu nhập ghi trong `expenses`, lệnh chuyển sang `revenues` trong một giao dịch MongoDB có giữ nguyên mã chứng từ. Trường hợp này cần replica set hoặc Atlas.

### `expenses`

Sổ chi phí chỉ đọc `expenses`. Cơ sở vật chất dùng `financeSourceId=facilities`. Tài sản nhập từ Excel hoặc chuyển từ `equipment` giữ mã và thông tin khấu hao trong `asset`. Phiếu thu hồi vốn vẫn tham chiếu cùng `_id`. Phiếu nhập hàng ở riêng trong `purchases`. Khoản dịch vụ tiệt trùng liên kết với phiếu nhập là một khoản chi riêng.

Để chuyển dữ liệu cũ, sao lưu, dừng ghi từ phiên bản cũ rồi chạy thử `bun run db:merge-equipment`. Chạy `bun run db:merge-equipment --apply` trên replica set hoặc Atlas. Lệnh lưu bản sao BSON vào `backups/`, kiểm tra dữ liệu đã ghi rồi xóa đúng những dòng đã chuyển trong cùng giao dịch. Nếu có xung đột ID hoặc mã tài sản thì dừng.

### `expensepayments`

Chứng từ gom các khoản tiệt trùng được thanh toán cùng lúc. Lưu ngày trả, bên nhận, nguồn tiền, tổng số lít, tổng tiền và `lines[]` tham chiếu từng expense/phiếu nhập. Một lần thanh toán có thể chốt nhiều khoản cuối tuần; các expense tương ứng được chuyển sang `paid` và lưu `paymentId`, `paidAt`.

### `importlogs`

Lưu hash file, thời điểm import, tổng dòng hợp lệ/lỗi theo sheet. Lỗi chi tiết dùng tên `rowErrors` để tránh pathname `errors` dành riêng của Mongoose.

## Chỉ mục

- Unique: `products.code`, `productsizes.code`, `productsizes.name`, `ingredients.code`, `expenses.asset.code` (sparse).
- Sổ thu dùng chỉ mục `{ saleDate: -1, _id: -1 }` và cho phép nhiều khoản thu cùng ngày.
- Sparse/index: `legacyId` trên các bản ghi có nguồn Excel.
- Date index: `purchases.purchaseDate`, `expenses.expenseDate`.

## Truy vết legacy

Mọi collection nhập từ Excel đều có `sourceSheet`, `sourceRow`, `legacyId`. Không xóa các giá trị bất thường trong migration; việc sửa dữ liệu phải trở thành thay đổi có chủ đích sau đối soát.
