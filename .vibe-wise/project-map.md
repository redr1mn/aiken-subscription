# Project Map

## Purpose
Web3 Subscription Vault — Giao thức thu phí thuê bao định kỳ (pull-payment) kết hợp thẻ hội viên động CIP-68 trên Cardano Preprod Testnet.

## Requirements
- Giao thức chuẩn hóa: `Provider` (`Address`), chu kỳ 10 phút (`600_000 ms`), phí gốc 10 ADA (`10_000_000` Lovelace).
- Hạng thẻ CIP-68 & giảm giá: Bronze (Kỳ 1–2, 0%, 10 ADA), Silver (Kỳ 3–5, 10%, 9 ADA), Gold (Kỳ 6+, 20%, 8 ADA).
- Nghiệp vụ on-chain: `Subscribe` (trả Kỳ 1 + nạp quỹ + mint CIP-68 `100`/`222` số thứ tự tự tăng theo mô hình Module 04), `TopUp` (bất kỳ ai, giữ nguyên Datum & NFT `100`), `Charge` (chỉ Provider, không thu sớm, thu đúng 1 kỳ, thu trễ trượt hạn +10 phút từ lúc thu thực tế), `Cancel` (chỉ chủ thẻ `222`, burn cả `100` & `222`, trả hết ADA).
- Nâng cao: `Batch Collect` (gộp thu nhiều Vault trong 1 Tx, chống Double Satisfaction, tối ưu Fee & ExUnits).
- Kiểm thử: `aiken check` 100% pass (happy paths + attack vectors; điểm cộng property-based).
- Giao diện: Next.js + MeshJS + CIP-30 trên Preprod (dùng Astryx theme neutral, tập trung UX): Subscriber Portal & Provider Dashboard (phân loại trạng thái có tính `min-UTxO`, chống bấm đúp, báo lỗi thân thiện).
- Nộp bài trước 20/12/2026 trên Private Repo riêng kèm 6 Preprod TxHashes và thống kê Fee/ExUnits.

## Components
- `AGENTS.md`, `GEMINI.md`, `CONTEXT.md`: Khung định tuyến ICM L0–L1 ở gốc repo (`C:\Users\Win\Projects\aiken-subscription`).
- `_shared/protocol-spec.md`, `_shared/security-invariants.md`, `_shared/ux-contract.md`: Tài liệu quy chuẩn Factory (L3) ghi nhận yêu cầu nghiệp vụ, danh sách kịch bản tấn công và hợp đồng UX.
- `_tools/links.py`: Script kiểm tra liên kết và đường dẫn `Inputs` trong các file `CONTEXT.md`.
- `01_onchain/`, `02_offchain/`, `03_frontend/`, `04_preprod-proofs/`: 4 thư mục chặng Pipeline kèm `CONTEXT.md` và `output/.gitkeep` (chưa có mã nguồn).
- `README.md`: Khung báo cáo nộp bài đã chuẩn hóa văn phong (đợi điền TxHash và số liệu đo đạc sau Chặng 4).

## Main Flow
`?` (Chưa thống nhất thiết kế cùng người học.)

## Data and Trust Boundaries
- Chưa xác định thiết kế Datum, Redeemer, validator và ranh giới tin cậy cùng người học.

## Build and Deployment
- Repo Git tại `C:\Users\Win\Projects\aiken-subscription`.
- Môi trường đã xác nhận: `node v26.15.0` (chưa xác nhận được phiên bản `aiken` do quyền truy cập sandbox; `pnpm`/`bun` không có trong PATH sandbox).

## Unknowns
- Kiến trúc validator on-chain (Oracle, Vault, Minting Policy, cơ chế Batch Collect).
- Cấu trúc CIP-68 Datum, Redeemer và kiểm soát `validity_range`.
- Cấu trúc dự án off-chain (MeshJS) và tích hợp Astryx vào Next.js.
- Cách tính `min-UTxO` và quản lý trạng thái giao dịch trên Frontend.
- Thiết lập triển khai Preprod (Blockfrost key, ví Provider/Subscriber, Reference Scripts).
