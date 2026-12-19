# Web3 Subscription Vault

Dự án triển khai giao thức thu phí thuê bao định kỳ và thẻ hội viên động chuẩn CIP-68 trên Cardano Preprod Testnet bằng Aiken (Plutus V3), MeshJS và Next.js. Người dùng nạp trước ADA vào Vault để nhận thẻ User NFT (`222`) có số thứ tự tăng dần; Nhà cung cấp rút đúng phí của từng chu kỳ sau khi đến hạn và cập nhật hạng thẻ trên chuỗi.

## Thông số giao thức

| Tham số | Giá trị | Ghi chú |
|---|---|---|
| `Provider` | `addr_test1qr9cedm02dlmuss0kh65vpsws7ts2lhm3etc3ge7suhumfs8dw8f8slhtycgqtvx5yqm8jq0dy83lcdssf9cmfyhv7hqrjj43m` | Kiểu `cardano/address.{Address}` nhận doanh thu |
| Chu kỳ thanh toán | `600_000` ms | 10 phút theo POSIXTime |
| Mức phí gốc | `10_000_000` Lovelace | 10 ADA mỗi chu kỳ |

Hạng thẻ CIP-68 và mức phí áp dụng cho từng kỳ thanh toán:

| Hạng thẻ | Kỳ thanh toán | Giảm giá | Phí thực thu kỳ đó |
|---|---|---|---|
| Bronze | Kỳ 1 đến Kỳ 2 | 0% | 10 ADA (`10_000_000` Lovelace) |
| Silver | Kỳ 3 đến Kỳ 5 | 10% | 9 ADA (`9_000_000` Lovelace) |
| Gold | Từ Kỳ 6 trở đi | 20% | 8 ADA (`8_000_000` Lovelace) |

## Thông tin triển khai Cardano Preprod

Cấu hình triển khai thực tế lưu tại [`02_offchain/output/deployment.preprod.json`](02_offchain/output/deployment.preprod.json):

| Thành phần | Giá trị |
|---|---|
| Oracle Policy ID | `36439c4e59314a021b0c0707498f9f6a2161fd20e4c37baaebb0d9df` |
| Oracle Address | `addr_test1wpt3wczwdfrdj8u7jeggl6a35xl5736x43r8cmdqk3mwszcj6rwxk` |
| Vault Policy ID | `f4ddfe34dd817c966c9fb3606cf3cca1a1d73cf52e451cffac4bb4fc` |
| Vault Address | `addr_test1wr6dml35mkqhe9nvn7ekqm8nejs6r4eu75hy288l439mflqnmdwhn` |
| Vault Reward Address | `stake_test17r6dml35mkqhe9nvn7ekqm8nejs6r4eu75hy288l439mflqnnnkqe` |
| Deploy Reference Scripts & Stake Reg | [`dae482013ade409d0d7362ad542f1a7b1e098a97c3ea5e1eec6332269d88cc26`](https://preprod.cardanoscan.io/transaction/dae482013ade409d0d7362ad542f1a7b1e098a97c3ea5e1eec6332269d88cc26) |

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

Các lệnh kiểm tra và chạy dự án:

```bash
# 1. Kiểm thử và biên dịch hợp đồng on-chain (46/46 tests, 640 checks)
cd 01_onchain
aiken check
aiken build
cp plutus.json output/plutus.json

# 2. Cài đặt, cấu hình biến môi trường (tùy chọn deploy/script) và chạy kiểm thử off-chain (16/16 tests)
cd ../02_offchain
npm install
cp .env.example .env
npm test

# 3. Cài đặt, cấu hình Blockfrost Preprod và chạy giao diện web
cd ../03_frontend
npm install
cp .env.example .env.local
npm run dev
```

Ghi chú biến môi trường:

- `02_offchain/.env`: khai báo `BLOCKFROST_PROJECT_ID`, `PROVIDER_MNEMONIC`, `PROVIDER_ADDRESS` và `SUBSCRIBER_MNEMONIC` khi tự deploy lại hoặc chạy script kiểm chứng trong `04_preprod-proofs/scripts/`.
- `03_frontend/.env.local`: chỉ cần `BLOCKFROST_PROJECT_ID` để đọc trạng thái và đánh giá giao dịch từ Preprod (nếu bỏ trống, giao diện chạy chế độ dữ liệu mẫu cục bộ).

## Bằng chứng giao dịch trên Cardano Preprod

Danh sách 6 giao dịch bắt buộc đã xác nhận trên Preprod (đối chiếu chi tiết tại [`04_preprod-proofs/output/tx-hashes.md`](04_preprod-proofs/output/tx-hashes.md)):

| Hạng mục | Mô tả | Preprod TxHash |
|---|---|---|
| Subscribe | Member #1, nạp `25.00 tADA`, trả Kỳ 1 (`10.00 tADA`) và mint cặp CIP-68 (`100`, `222`) | [`1296bea71866b9358a11ee64f0e5aa6dc76bd7b2c242ba2ff24cd6f36c9c0f6f`](https://preprod.cardanoscan.io/transaction/1296bea71866b9358a11ee64f0e5aa6dc76bd7b2c242ba2ff24cd6f36c9c0f6f) |
| TopUp | Member #1, nạp `+20.00 tADA` (`25.00 -> 45.00 tADA`), giữ nguyên thẻ `100` và Datum | [`358da319a80101a7678b429b682538ccc1014894f8a70c33d03ee9ff8c335dca`](https://preprod.cardanoscan.io/transaction/358da319a80101a7678b429b682538ccc1014894f8a70c33d03ee9ff8c335dca) |
| Cancel | Member #1, chủ thẻ `222` đốt cả cặp `222` và `100`, hoàn `45.00 tADA` về ví người hủy | [`fcaf7460b23621b60a4d43c7a9f43a21d12a305a2f740fd39f1ca110eb9dc1a7`](https://preprod.cardanoscan.io/transaction/fcaf7460b23621b60a4d43c7a9f43a21d12a305a2f740fd39f1ca110eb9dc1a7) |
| Single Charge (đúng hạn, thăng hạng) | Member #3, `paidCycles` tăng `2 -> 3` (Bronze sang Silver `-10%`), thu `9.00 tADA` (`35.00 -> 26.00 tADA`) | [`280e1293de19fedf55001945a2b95618665398f186fa04d051342b05748fe693`](https://preprod.cardanoscan.io/transaction/280e1293de19fedf55001945a2b95618665398f186fa04d051342b05748fe693) |
| Single Charge (quá hạn / thu trễ) | Member #3, trễ ~53 phút, chỉ thu 1 kỳ `9.00 tADA` (`paidCycles 3 -> 4`) và trượt hạn +10 phút từ lúc thu | [`3151b8842e2c025e7de29890f9a9d75fba3515ef4716ca4ea17043af0d615b14`](https://preprod.cardanoscan.io/transaction/3151b8842e2c025e7de29890f9a9d75fba3515ef4716ca4ea17043af0d615b14) |
| Batch Collect (3 gói) | Thu gộp chính xác 3 gói (`#3` Silver `9 tADA`, `#4` Silver `9 tADA`, `#6` Bronze `10 tADA`), tổng `28.00 tADA` bằng Withdraw-Zero | [`ab26cad8b7451cf83e26a4ecc3f26bbd78e59e522921f8dbab74adcb055f94c6`](https://preprod.cardanoscan.io/transaction/ab26cad8b7451cf83e26a4ecc3f26bbd78e59e522921f8dbab74adcb055f94c6) |

## Thống kê phí giao dịch và ExUnits

Các số liệu `Tx Fee`, `Tx Size` và `ExUnits` trích trực tiếp từ Blockfrost Preprod (chi tiết từng redeemer tại [`04_preprod-proofs/output/benchmark.md`](04_preprod-proofs/output/benchmark.md)):

| Giao dịch | Số gói | Tx Size (bytes) | Tx Fee (ADA) | ExUnits (Mem) | ExUnits (CPU) |
|---|---:|---:|---:|---:|---:|
| Subscribe | 1 | 1,078 | 0.331808 | 553,706 | 206,339,552 |
| TopUp | 1 | 676 | 0.262784 | 200,948 | 69,766,153 |
| Cancel | 1 | 550 | 0.259997 | 239,990 | 76,753,699 |
| Single Charge | 1 | 788 | 0.283060 | 386,467 | 134,164,398 |
| 3 x Single Charge (tổng đối chiếu) | 3 | 2,364 | 0.849180 | 1,159,401 | 402,493,194 |
| Batch Collect | 3 | 1,358 | 0.358839 | 1,000,493 | 345,953,394 |

So với việc chạy 3 giao dịch `Single Charge` riêng lẻ, `Batch Collect` 3 gói kết hợp Withdraw-Zero và Reference Scripts giảm **57.7%** `Tx Fee` (`0.490341 ADA`), **42.6%** `Tx Size` (`1,006` bytes), **13.7%** `ExUnits (Mem)` và **14.0%** `ExUnits (CPU)`.
