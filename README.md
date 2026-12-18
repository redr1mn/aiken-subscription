# Web3 Subscription Vault

Dự án triển khai giao thức thu phí thuê bao định kỳ và thẻ hội viên động chuẩn CIP-68 trên Cardano Preprod Testnet bằng Aiken (Plutus V3), MeshJS và Next.js. Người dùng nạp trước ADA vào Vault để nhận thẻ User NFT (`222`) có số thứ tự tăng dần; Nhà cung cấp rút đúng phí của từng chu kỳ sau khi đến hạn và cập nhật hạng thẻ trên chuỗi.

## Thông số giao thức

| Tham số | Giá trị | Ghi chú |
|---|---|---|
| `Provider` | `Chưa triển khai` | Kiểu `cardano/address.{Address}` nhận doanh thu |
| Chu kỳ thanh toán | `600_000` ms | 10 phút theo POSIXTime |
| Mức phí gốc | `10_000_000` Lovelace | 10 ADA mỗi chu kỳ |

Hạng thẻ CIP-68 và mức phí áp dụng cho từng kỳ thanh toán:

| Hạng thẻ | Kỳ thanh toán | Giảm giá | Phí thực thu kỳ đó |
|---|---|---|---|
| Bronze | Kỳ 1 đến Kỳ 2 | 0% | 10 ADA (`10_000_000` Lovelace) |
| Silver | Kỳ 3 đến Kỳ 5 | 10% | 9 ADA (`9_000_000` Lovelace) |
| Gold | Từ Kỳ 6 trở đi | 20% | 8 ADA (`8_000_000` Lovelace) |

## Cấu trúc dự án

| Thư mục | Chức năng |
|---|---|
| `01_onchain/` | Hợp đồng thông minh Aiken (Plutus V3), bộ kiểm thử unit/fuzz và bản biên dịch `output/plutus.json` |
| `02_offchain/` | Thư viện giao dịch MeshJS/TypeScript, tính `min-UTxO`, triển khai Reference Scripts và kiểm thử off-chain |
| `03_frontend/` | Ứng dụng Next.js dùng giao diện Astryx (neutral theme) gồm Cổng Khách hàng và Bảng điều khiển Nhà cung cấp |
| `04_preprod-proofs/` | Script chạy 6 giao dịch chứng minh trên Preprod và tổng hợp chỉ số `Tx Fee`, `ExUnits` |
| `_shared/` | Tài liệu quy chuẩn giao thức, danh sách kịch bản bảo mật và đặc tả UX |
| `_tools/` | Script kiểm tra liên kết và đường dẫn tài liệu trong repo (`links.py`) |

## Cài đặt và chạy cục bộ

Yêu cầu môi trường:

- Aiken (Plutus V3, khuyến nghị `v1.1.23` trở lên)
- Node.js (v20 trở lên)
- Blockfrost Preprod API key và ví CIP-30 mạng Preprod có sẵn tADA (đã thiết lập collateral)

Các lệnh kiểm tra và chạy dự án sau khi hoàn thiện từng chặng:

```bash
# 1. Kiểm thử và biên dịch hợp đồng on-chain
cd 01_onchain
aiken check
aiken build

# 2. Cài đặt và chạy kiểm thử off-chain
cd ../02_offchain
npm install
npm test

# 3. Cài đặt và chạy giao diện web
cd ../03_frontend
npm install
cp .env.example .env.local
npm run dev
```

Chi tiết biến môi trường (`.env.example`) và địa chỉ hợp đồng triển khai sẽ được cập nhật sau khi hoàn tất Chặng 2 (`02_offchain/output/deployment.preprod.json`).

## Bằng chứng giao dịch trên Cardano Preprod

Danh sách 6 giao dịch bắt buộc sẽ được điền sau khi chạy Chặng 4 (`04_preprod-proofs/`):

| Hạng mục | Mô tả | Preprod TxHash |
|---|---|---|
| Subscribe | Đăng ký gói mới, trả Kỳ 1 (`10 ADA`) và mint cặp CIP-68 (`100`, `222`) | `Chưa chạy` |
| TopUp | Nạp thêm ADA vào Vault, giữ nguyên thẻ `100` và Datum | `Chưa chạy` |
| Cancel | Chủ thẻ `222` đốt cả cặp `222` và `100`, nhận lại toàn bộ ADA còn dư | `Chưa chạy` |
| Single Charge (đúng hạn, thăng hạng) | Thu đúng hạn chạm mốc giảm giá Bronze sang Silver (`9 ADA`) | `Chưa chạy` |
| Single Charge (quá hạn / thu trễ) | Thu sau khi trễ chu kỳ, chỉ thu 1 kỳ và trượt hạn +10 phút từ lúc thu | `Chưa chạy` |
| Batch Collect (3 gói) | Thu gộp chính xác 3 gói đến hạn trong 1 giao dịch | `Chưa chạy` |

## Thống kê phí giao dịch và ExUnits

Các số liệu `Tx Fee` và `ExUnits` lấy trực tiếp từ các giao dịch đã xác nhận trên Cardano Preprod:

| Giao dịch | Số gói | Tx Fee (ADA) | ExUnits (Mem) | ExUnits (CPU) |
|---|---|---|---|---|
| Subscribe | 1 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
| TopUp | 1 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
| Cancel | 1 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
| Single Charge | 1 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
| 3 x Single Charge (tổng đối chiếu) | 3 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
| Batch Collect | 3 | `Chưa đo` | `Chưa đo` | `Chưa đo` |
