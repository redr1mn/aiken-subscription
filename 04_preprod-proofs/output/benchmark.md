# Benchmark Tx Fee và ExUnits trên Cardano Preprod

Dữ liệu trích trực tiếp từ endpoint `/txs/{hash}` và `/txs/{hash}/redeemers` của Blockfrost Preprod.

| Giao dịch | Số gói | Tx Size (bytes) | Tx Fee (Lovelace) | Tx Fee (ADA) | ExUnits (Mem) | ExUnits (CPU) |
|---|---:|---:|---:|---:|---:|---:|
| Subscribe | 1 | 1,078 | 331,808 | 0.331808 | 553,706 | 206,339,552 |
| TopUp | 1 | 676 | 262,784 | 0.262784 | 200,948 | 69,766,153 |
| Cancel | 1 | 550 | 259,997 | 0.259997 | 239,990 | 76,753,699 |
| Single Charge (Bronze -> Silver) | 1 | 788 | 283,060 | 0.283060 | 386,467 | 134,164,398 |
| Single Charge (quá hạn) | 1 | 788 | 283,060 | 0.283060 | 386,467 | 134,164,398 |
| 3 x Single Charge (tổng đối chiếu) | 3 | 2,364 | 849,180 | 0.849180 | 1,159,401 | 402,493,194 |
| Batch Collect (Withdraw-Zero + Ref Scripts) | 3 | 1,358 | 358,839 | 0.358839 | 1,000,493 | 345,953,394 |

## So sánh Batch Collect (3 gói) với 3 x Single Charge

- **Tx Fee:** tiết kiệm **57.7%** (0.490341 ADA, tức 490,341 Lovelace)
- **ExUnits (Mem):** tiết kiệm **13.7%** (158,908 đơn vị)
- **ExUnits (CPU):** tiết kiệm **14.0%** (56,539,800 bước)
- **Tx Size:** tiết kiệm **42.6%** (1,006 bytes)

## Chi tiết Redeemer của Batch Collect (3 gói)

| Purpose | Index | Mem | CPU | Redeemer Fee (Lovelace) |
|---|---:|---:|---:|---:|
| spend | 0 | 57,791 | 18,960,347 | 4,702 |
| spend | 1 | 61,685 | 21,537,824 | 5,113 |
| spend | 3 | 69,473 | 26,692,778 | 5,934 |
| reward | 0 | 811,544 | 278,762,445 | 66,925 |

## Tham chiếu Batch Collect 3 gói Bronze

- TxHash: [`58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23`](https://preprod.cardanoscan.io/transaction/58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23)
- Tx Fee: 0.358186 ADA (358,186 Lovelace), Size: 1,358 bytes, Mem: 992,275, CPU: 343,475,490
