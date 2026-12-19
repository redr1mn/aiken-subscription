use subscription/constants.{
  image_bronze, image_gold, image_silver, tier_bronze, tier_gold, tier_silver,
}

/// Membership tier name determined by total paid cycles:
/// - Bronze: Cycle 1..2 (0% discount)
/// - Silver: Cycle 3..5 (10% discount)
/// - Gold:   Cycle 6+   (20% discount)
pub fn tier_name(paid_cycles: Int) -> ByteArray {
  if paid_cycles <= 2 {
    tier_bronze
  } else if paid_cycles <= 5 {
    tier_silver
  } else {
    tier_gold
  }
}

/// Static tier artwork URI matching the membership tier
pub fn tier_image(paid_cycles: Int) -> ByteArray {
  if paid_cycles <= 2 {
    image_bronze
  } else if paid_cycles <= 5 {
    image_silver
  } else {
    image_gold
  }
}

/// Fee in Lovelace for the target cycle number (`new_paid_cycles`):
/// - Cycle 1..2: 100% of base_fee (10 ADA)
/// - Cycle 3..5:  90% of base_fee (9 ADA)
/// - Cycle 6+:    80% of base_fee (8 ADA)
pub fn cycle_fee(target_cycle: Int, base_fee: Int) -> Int {
  if target_cycle <= 2 {
    base_fee
  } else if target_cycle <= 5 {
    base_fee * 90 / 100
  } else {
    base_fee * 80 / 100
  }
}
