use aiken/collection/dict
use aiken/collection/list
use aiken/interval.{Finite, Interval, IntervalBound}
use aiken/primitive/bytearray
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets.{AssetName, PolicyId, Value, flatten, lovelace_of, quantity_of, tokens}
use cardano/transaction.{InlineDatum, Input, Output, ValidityRange}
use cocktail/vodka_converter.{convert_int_to_bytes}
use subscription/constants.{
  cip68_prefix_100, cip68_prefix_222, key_image, key_name, key_next_billing,
  key_paid_cycles, key_tier, max_tx_window_ms, member_name_prefix,
}
use subscription/pricing.{cycle_fee, tier_image, tier_name}
use subscription/types.{Cip68Datum, VaultState}

/// Build the human-readable member label: "Member #1", "Member #2", ...
pub fn member_label(member_index: Int) -> ByteArray {
  bytearray.concat(member_name_prefix, convert_int_to_bytes(member_index))
}

/// Build CIP-68 (100) Reference NFT asset name for a member index
pub fn ref_asset_name(member_index: Int) -> AssetName {
  bytearray.concat(cip68_prefix_100, member_label(member_index))
}

/// Build CIP-68 (222) User NFT asset name for a member index
pub fn user_asset_name(member_index: Int) -> AssetName {
  bytearray.concat(cip68_prefix_222, member_label(member_index))
}

/// Derive the matching (222) User NFT name from a (100) Reference NFT name
pub fn user_name_from_ref(ref_name: AssetName) -> AssetName {
  bytearray.concat(cip68_prefix_222, bytearray.drop(ref_name, 4))
}

/// Deterministically construct the canonical CIP-68 Datum for a Vault.
/// Comparing `output.datum == InlineDatum(build_cip68_datum(...))` validates both
/// wallet-visible CIP-68 metadata and typed VaultState in a single structural equality check.
pub fn build_cip68_datum(
  member_index: Int,
  paid_cycles: Int,
  next_billing: Int,
) -> Cip68Datum {
  let name_data: Data = member_label(member_index)
  let image_data: Data = tier_image(paid_cycles)
  let tier_data: Data = tier_name(paid_cycles)
  let cycles_data: Data = paid_cycles
  let billing_data: Data = next_billing

  Cip68Datum {
    metadata: [
      Pair(key_name, name_data),
      Pair(key_image, image_data),
      Pair(key_tier, tier_data),
      Pair(key_paid_cycles, cycles_data),
      Pair(key_next_billing, billing_data),
    ],
    version: 1,
    extra: VaultState { member_index, paid_cycles, next_billing },
  }
}

/// Extract tight finite validity bounds `(t_low, t_high)` and enforce
/// `0 <= t_high - t_low <= max_tx_window_ms`.
pub fn expect_tight_validity_range(range: ValidityRange) -> (Int, Int) {
  expect Interval {
    lower_bound: IntervalBound { bound_type: Finite(t_low), .. },
    upper_bound: IntervalBound { bound_type: Finite(t_high), .. },
  } = range
  expect t_low <= t_high
  expect t_high - t_low <= max_tx_window_ms
  (t_low, t_high)
}

/// Verify an output value holds ONLY ADA plus exactly 1 unit of `(policy_id, asset_name)`.
/// Blocks native token / dust injection into Vault or Oracle UTxOs.
pub fn is_clean_nft_value(
  value: Value,
  policy_id: PolicyId,
  asset_name: AssetName,
) -> Bool {
  and {
    quantity_of(value, policy_id, asset_name) == 1,
    list.length(flatten(value)) == 2,
  }
}

/// Verify `provider` signed the transaction (extracts payment VerificationKeyHash).
pub fn is_signed_by_address(
  extra_signatories: List<ByteArray>,
  addr: Address,
) -> Bool {
  expect VerificationKey(vkh) = addr.payment_credential
  list.has(extra_signatories, vkh)
}

/// Total Lovelace sent to `target` across all transaction outputs
pub fn lovelace_to_address(outputs: List<Output>, target: Address) -> Int {
  list.foldl(
    outputs,
    0,
    fn(o, acc) {
      if o.address == target {
        acc + lovelace_of(o.value)
      } else {
        acc
      }
    },
  )
}

/// Total Lovelace spent from `target` across all transaction inputs
pub fn lovelace_from_address(inputs: List<Input>, target: Address) -> Int {
  list.foldl(
    inputs,
    0,
    fn(i, acc) {
      if i.output.address == target {
        acc + lovelace_of(i.output.value)
      } else {
        acc
      }
    },
  )
}

/// Airtight Provider payment check supporting both:
/// - External fee-payer (provider has 0 inputs, receives >= required_fee), and
/// - Provider paying tx fee from own inputs (provider net change + tx_fee >= required_fee).
pub fn is_provider_paid(
  inputs: List<Input>,
  outputs: List<Output>,
  tx_fee: Int,
  provider: Address,
  required_fee: Int,
) -> Bool {
  let out_lovelace = lovelace_to_address(outputs, provider)
  let in_lovelace = lovelace_from_address(inputs, provider)
  and {
    out_lovelace >= required_fee,
    out_lovelace + tx_fee >= in_lovelace + required_fee,
  }
}

/// Extract the single CIP-68 (100) Reference NFT name from a Vault output value.
pub fn expect_single_vault_ref_token(
  value: Value,
  own_policy: PolicyId,
) -> AssetName {
  expect [Pair(ref_name, 1)] = value |> tokens(own_policy) |> dict.to_pairs()
  expect bytearray.starts_with(ref_name, cip68_prefix_100)
  ref_name
}

/// Validate a single Vault transition for `Charge` (used by both SingleCharge and BatchCharge)
/// and return the exact Lovelace fee collected from this Vault.
pub fn validate_vault_charge(
  vault_in: Input,
  vault_out: Output,
  own_policy: PolicyId,
  cycle_duration: Int,
  base_fee: Int,
  t_low: Int,
  t_high: Int,
) -> Int {
  let ref_name = expect_single_vault_ref_token(vault_in.output.value, own_policy)

  expect InlineDatum(raw_in_datum) = vault_in.output.datum
  expect Cip68Datum { extra: VaultState { member_index, paid_cycles, next_billing }, .. }: Cip68Datum =
    raw_in_datum

  // 1. No early charging: block time >= t_low >= next_billing
  expect t_low >= next_billing
  // 2. Verify ref_name matches member_index stored in datum
  expect ref_name == ref_asset_name(member_index)

  // 3. Process strictly 1 cycle, compute discounted fee for the new cycle
  let new_paid_cycles = paid_cycles + 1
  let fee = cycle_fee(new_paid_cycles, base_fee)
  let expected_next_billing = t_high + cycle_duration

  let in_lovelace = lovelace_of(vault_in.output.value)
  let out_lovelace = lovelace_of(vault_out.value)

  // 4. Continuing output stays at exact same address, clean value with exact balance left
  expect vault_out.address == vault_in.output.address
  expect out_lovelace == in_lovelace - fee
  expect is_clean_nft_value(vault_out.value, own_policy, ref_name)

  // 5. Dynamic CIP-68 metadata & VaultState updated cleanly in 1 structural check
  let expected_datum =
    build_cip68_datum(member_index, new_paid_cycles, expected_next_billing)
  expect vault_out.datum == InlineDatum(expected_datum)

  fee
}

/// Check if an address belongs to our Vault script hash
pub fn is_vault_address(addr: Address, own_policy: PolicyId) -> Bool {
  addr.payment_credential == Script(own_policy)
}
