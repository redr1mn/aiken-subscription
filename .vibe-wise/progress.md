# Learning Progress

## Pending decision
- **Decision:** Mô hình hóa UTxO cho gói thuê bao và bộ đếm số thứ tự thành viên (`#1, #2...`)
- **Stage:** awaiting reasoning
- **Awaiting:** Cách người học đề xuất tổ chức các UTxO trên chuỗi, dữ liệu cần lưu trong mỗi UTxO gói thuê bao, và cơ chế quản lý số thứ tự tăng dần.

## Mô hình eUTxO trên Cardano
- **Introduced:** Khái niệm UTxO như từng "phong bì" độc lập chứa tài sản (ADA + NFT) kèm Datum, và quy tắc tiêu hủy UTxO cũ để tạo UTxO mới qua Validator.
- **Demonstrated understanding:** Chưa có.
- **Needs reinforcement:** Áp dụng tư duy eUTxO để tách trạng thái từng người dùng và trạng thái chung của hệ thống.

## Chuẩn CIP-68 (Reference NFT `100` & User NFT `222`)
- **Introduced:** Cơ chế cặp token `100` (Reference NFT nằm trên hợp đồng giữ Datum metadata động) và `222` (User NFT nằm trong ví người dùng chứng minh quyền sở hữu), liên kết với nhau qua cùng Policy ID và hậu tố tên token.
- **Demonstrated understanding:** Chưa có.
- **Needs reinforcement:** Vận dụng cặp `100`/`222` vào thiết kế UTxO Vault và kiểm soát quyền `Cancel`.
