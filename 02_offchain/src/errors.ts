export interface TranslatedCardanoError {
  title: string;
  message: string;
  recovery: string;
  raw: string;
}

function extractRawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/**
 * Map raw CIP-30, MeshJS, Blockfrost, and Plutus V3 validator errors
 * into clear Vietnamese guidance with concrete recovery steps.
 */
export function translateCardanoError(err: unknown): TranslatedCardanoError {
  const raw = extractRawErrorMessage(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes("user declined") ||
    lower.includes("declined to sign") ||
    lower.includes("user rejected") ||
    lower.includes("canceled by user") ||
    lower.includes("txsignerror")
  ) {
    return {
      title: "Bạn đã hủy ký giao dịch",
      message: "Ví CIP-30 chưa ký giao dịch nên chưa có thay đổi nào được gửi lên mạng.",
      recovery: "Bấm lại nút thao tác và chọn Xác nhận (Sign) trên cửa sổ ví khi sẵn sàng.",
      raw,
    };
  }

  if (lower.includes("collateral")) {
    return {
      title: "Ví chưa có Collateral hợp lệ",
      message: "Giao dịch hợp đồng thông minh Plutus V3 yêu cầu ít nhất một UTxO chỉ chứa ADA (>= 5 tADA) làm tài sản thế chấp.",
      recovery: "Mở cài đặt ví (Eternl / Lace / Nami) bật hoặc tạo UTxO Collateral >= 5 tADA trên mạng Preprod rồi thử lại.",
      raw,
    };
  }

  if (
    lower.includes("badinputsutxo") ||
    lower.includes("input already spent") ||
    lower.includes("already spent") ||
    lower.includes("utxo not found")
  ) {
    return {
      title: "UTxO vừa được giao dịch khác sử dụng",
      message: "Trạng thái trên chuỗi vừa thay đổi (do người khác vừa Subscribe/TopUp hoặc giao dịch trước đó vừa vào block).",
      recovery: "Chờ khoảng 20 giây để đồng bộ block mới, làm mới danh sách và thực hiện lại.",
      raw,
    };
  }

  if (
    lower.includes("outsidevalidityintervalutxo") ||
    lower.includes("validity interval") ||
    lower.includes("t_low >= next_billing") ||
    lower.includes("not due") ||
    lower.includes("chưa đến hạn")
  ) {
    return {
      title: "Ngoài khung thời gian hợp lệ",
      message: "Giao dịch đã quá cửa sổ 2 phút hoặc gói thuê bao chưa chạm mốc đến hạn thu phí.",
      recovery: "Kiểm tra lại đồng hồ đếm ngược đến hạn thu phí hoặc thực hiện lại giao dịch để lấy khung thời gian mới.",
      raw,
    };
  }

  if (
    lower.includes("stakekeynotregistered") ||
    lower.includes("withdrawalsnotinrewards") ||
    lower.includes("stake credential")
  ) {
    return {
      title: "Chưa đăng ký Stake Credential cho Batch Collect",
      message: "Hợp đồng Withdraw-Zero cần được đăng ký Stake Script 1 lần trên Preprod trước khi thu gộp.",
      recovery: "Chạy bước deploy/đăng ký Stake Script trong `02_offchain/` trước khi gọi Batch Collect.",
      raw,
    };
  }

  if (
    lower.includes("outputtoosmallutxo") ||
    lower.includes("min-utxo") ||
    lower.includes("minimum utxo")
  ) {
    return {
      title: "Số dư sau trừ phí thấp hơn mức min-UTxO",
      message: "Số ADA còn lại trong Vault không đủ để giữ thẻ Reference NFT (100) và Inline Datum trên chuỗi.",
      recovery: "Khách hàng cần TopUp thêm ADA vào Vault trước khi có thể thu phí chu kỳ tiếp theo.",
      raw,
    };
  }

  if (
    lower.includes("insufficient") ||
    lower.includes("valuenotconserved") ||
    lower.includes("not enough ada") ||
    lower.includes("thiếu số dư")
  ) {
    return {
      title: "Không đủ số dư tADA",
      message: "Số dư ví hoặc số dư Vault hiện tại không đủ để thanh toán khoản phí và tiền cọc UTxO.",
      recovery: "Kiểm tra lại số tADA khả dụng trong ví (hoặc nạp thêm vào Vault qua TopUp) rồi thử lại.",
      raw,
    };
  }

  if (
    lower.includes("network") ||
    lower.includes("mainnet") ||
    lower.includes("preprod")
  ) {
    return {
      title: "Sai mạng Cardano trên ví",
      message: "Ứng dụng chỉ chạy trên Cardano Preprod Testnet.",
      recovery: "Chuyển mạng ví CIP-30 sang Preprod Testnet và kết nối lại.",
      raw,
    };
  }

  return {
    title: "Giao dịch không thành công",
    message: "Không thể dựng hoặc gửi giao dịch lên mạng Preprod.",
    recovery: "Kiểm tra kết nối Blockfrost, trạng thái ví Preprod và chi tiết kỹ thuật bên dưới.",
    raw,
  };
}
