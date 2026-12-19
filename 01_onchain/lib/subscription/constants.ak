/// CIP-68 (100) Reference NFT 4-byte label prefix
pub const cip68_prefix_100: ByteArray = #"000643b0"

/// CIP-68 (222) User NFT 4-byte label prefix
pub const cip68_prefix_222: ByteArray = #"000de140"

/// Human-readable prefix for sequential member asset names ("Member #1", "Member #2"...)
pub const member_name_prefix: ByteArray = "Member #"

/// Maximum allowed validity window [t_low, t_high] in milliseconds (2 minutes).
/// Prevents pushing next_billing far into the future on Subscribe or backdating on late Charge.
pub const max_tx_window_ms: Int = 120_000

/// CIP-68 metadata keys (canonical fixed order for single-comparison validation)
pub const key_name: ByteArray = "name"
pub const key_image: ByteArray = "image"
pub const key_tier: ByteArray = "tier"
pub const key_paid_cycles: ByteArray = "paid_cycles"
pub const key_next_billing: ByteArray = "next_billing"

/// Tier names
pub const tier_bronze: ByteArray = "Bronze"
pub const tier_silver: ByteArray = "Silver"
pub const tier_gold: ByteArray = "Gold"

/// Compact static IPFS image URIs per tier (keeps inline Datum & min-UTxO small)
pub const image_bronze: ByteArray = "ipfs://QmSubVaultBronze"
pub const image_silver: ByteArray = "ipfs://QmSubVaultSilver"
pub const image_gold: ByteArray = "ipfs://QmSubVaultGold"
