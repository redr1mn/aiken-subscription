# Preprod TxHashes (6 giao dịch bắt buộc)

Tất cả số liệu dưới đây được truy vấn trực tiếp từ Blockfrost Preprod lúc `2026-12-19T10:53:54.396Z`.

## Hợp đồng triển khai

- Mạng: `Cardano Preprod Testnet`
- Provider Address: `addr_test1qr9cedm02dlmuss0kh65vpsws7ts2lhm3etc3ge7suhumfs8dw8f8slhtycgqtvx5yqm8jq0dy83lcdssf9cmfyhv7hqrjj43m`
- Oracle Policy ID: `36439c4e59314a021b0c0707498f9f6a2161fd20e4c37baaebb0d9df`
- Oracle Address: `addr_test1wpt3wczwdfrdj8u7jeggl6a35xl5736x43r8cmdqk3mwszcj6rwxk`
- Vault Policy ID: `f4ddfe34dd817c966c9fb3606cf3cca1a1d73cf52e451cffac4bb4fc`
- Vault Address: `addr_test1wr6dml35mkqhe9nvn7ekqm8nejs6r4eu75hy288l439mflqnmdwhn`
- Vault Reward Address (Withdraw-Zero): `stake_test17r6dml35mkqhe9nvn7ekqm8nejs6r4eu75hy288l439mflqnnnkqe`
- Deploy Reference Scripts & Stake Reg TxHash: [`dae482013ade409d0d7362ad542f1a7b1e098a97c3ea5e1eec6332269d88cc26`](https://preprod.cardanoscan.io/transaction/dae482013ade409d0d7362ad542f1a7b1e098a97c3ea5e1eec6332269d88cc26)

## 6 giao dịch bắt buộc

| # | Hạng mục | Block | Thời gian (UTC) | Preprod TxHash | Chi tiết xác minh on-chain |
|---|---|---|---|---|---|
| 1 | Subscribe | 5546547 | 2026-12-19T05:48:08.000Z | [`1296bea71866b9358a11ee64f0e5aa6dc76bd7b2c242ba2ff24cd6f36c9c0f6f`](https://preprod.cardanoscan.io/transaction/1296bea71866b9358a11ee64f0e5aa6dc76bd7b2c242ba2ff24cd6f36c9c0f6f) | Member #1, nạp 25.00 tADA, trả Kỳ 1 (10.00 tADA), paidCycles=1 (Bronze) |
| 2 | TopUp | 5546549 | 2026-12-19T05:50:03.000Z | [`358da319a80101a7678b429b682538ccc1014894f8a70c33d03ee9ff8c335dca`](https://preprod.cardanoscan.io/transaction/358da319a80101a7678b429b682538ccc1014894f8a70c33d03ee9ff8c335dca) | Member #1, nạp +20.00 tADA (25.00 -> 45.00 tADA), giữ nguyên paidCycles=1 (Bronze) |
| 3 | Cancel | 5546606 | 2026-12-19T06:07:59.000Z | [`fcaf7460b23621b60a4d43c7a9f43a21d12a305a2f740fd39f1ca110eb9dc1a7`](https://preprod.cardanoscan.io/transaction/fcaf7460b23621b60a4d43c7a9f43a21d12a305a2f740fd39f1ca110eb9dc1a7) | Member #1, burn cặp (100/222), hoàn 45.00 tADA về ví chủ thẻ |
| 4 | Single Charge (đúng hạn, Bronze -> Silver) | 5547161 | 2026-12-19T09:35:04.000Z | [`280e1293de19fedf55001945a2b95618665398f186fa04d051342b05748fe693`](https://preprod.cardanoscan.io/transaction/280e1293de19fedf55001945a2b95618665398f186fa04d051342b05748fe693) | Member #3, paidCycles 2 (Bronze) -> 3 (Silver), trừ 9.00 tADA (35.00 -> 26.00 tADA), nextBilling=2026-12-19T09:45:50.000Z |
| 5 | Single Charge (quá hạn / thu trễ) | 5547331 | 2026-12-19T10:38:51.000Z | [`3151b8842e2c025e7de29890f9a9d75fba3515ef4716ca4ea17043af0d615b14`](https://preprod.cardanoscan.io/transaction/3151b8842e2c025e7de29890f9a9d75fba3515ef4716ca4ea17043af0d615b14) | Member #3, quá hạn ~53 phút, chỉ thu 1 kỳ 9.00 tADA (paidCycles 3 -> 4, Silver), trượt nextBilling=2026-12-19T10:49:52.000Z |
| 6 | Batch Collect (3 gói, 2 Silver + 1 Bronze) | 5547364 | 2026-12-19T10:52:37.000Z | [`ab26cad8b7451cf83e26a4ecc3f26bbd78e59e522921f8dbab74adcb055f94c6`](https://preprod.cardanoscan.io/transaction/ab26cad8b7451cf83e26a4ecc3f26bbd78e59e522921f8dbab74adcb055f94c6) | Thu gộp 3 Vault: #3 (Silver->Silver, -9 tADA), #4 (Silver->Silver, -9 tADA), #6 (Bronze->Bronze, -10 tADA) — tổng doanh thu 28.00 tADA, Withdraw-Zero (có redeemer reward) |

## Giao dịch tham chiếu bổ sung

- Batch Collect 3 gói Bronze (chạy sớm hơn trong phiên kiểm thử UI): [`58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23`](https://preprod.cardanoscan.io/transaction/58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23) — Thu gộp 3 Vault: #3 (Bronze->Bronze, -10 tADA), #4 (Bronze->Bronze, -10 tADA), #5 (Bronze->Bronze, -10 tADA) — tổng doanh thu 30.00 tADA, Withdraw-Zero (có redeemer reward)
- Single Charge căn đồng bộ Member #4: [`bbde45c46c3239a586877566bfca1487a09e0c5e565c82c4b27a9930c008ce00`](https://preprod.cardanoscan.io/transaction/bbde45c46c3239a586877566bfca1487a09e0c5e565c82c4b27a9930c008ce00)
- Subscribe Member #6 (tạo gói Bronze cho Batch Collect đa hạng): [`cb9f5a4fdad5dd0c7c02e16651d325d460851e24dd45c3ff1dfd838e76cd8720`](https://preprod.cardanoscan.io/transaction/cb9f5a4fdad5dd0c7c02e16651d325d460851e24dd45c3ff1dfd838e76cd8720)
