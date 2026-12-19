use aiken/fuzz
use cardano/address.{Address, Script, from_script}
use cardano/assets.{add, from_lovelace}
use mocktail.{
  complete, invalid_before, invalid_hereafter, mock_policy_id,
  mock_pub_key_address, mock_pub_key_hash, mock_utxo_ref, mocktail_tx,
  required_signer_hash, script_withdrawal, tx_in, tx_in_inline_datum, tx_out,
  tx_out_inline_datum,
}
use subscription/constants.{max_tx_window_ms}
use subscription/helpers.{build_cip68_datum, ref_asset_name}
use subscription/pricing.{cycle_fee}
use subscription/types.{SingleCharge, TopUp}
use subscription_vault

const provider_addr: Address = mock_pub_key_address(0, None)
const provider_pkh = mock_pub_key_hash(0)
const attacker_addr: Address = mock_pub_key_address(9, None)
const oracle_policy = mock_policy_id(1)
const oracle_addr: Address = from_script(mock_policy_id(2))
const vault_policy = mock_policy_id(10)
const vault_addr: Address = from_script(vault_policy)
const cycle_ms = 600_000
const base_fee = 10_000_000
const t0 = 1_700_000_000_000

fn vault_val(lovelace: Int, idx: Int) {
  from_lovelace(lovelace) |> add(vault_policy, ref_asset_name(idx), 1)
}

// ─── Property 1: Tier pricing is monotonically non-increasing ───────────────

test prop_cycle_fee_non_increasing(cycle via fuzz.int_between(1, 50)) {
  let f_now = cycle_fee(cycle, base_fee)
  let f_next = cycle_fee(cycle + 1, base_fee)
  and {
    f_now >= 8_000_000,
    f_now <= 10_000_000,
    f_next <= f_now,
  }
}

// ─── Property 2: Any positive TopUp succeeds without touching Datum ─────────

test prop_topup_succeeds_for_any_positive_amount(
  deposit via fuzz.int_between(1, 500_000_000),
) {
  let v_ref = mock_utxo_ref(50, 0)
  let datum = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_out(True, vault_addr, vault_val(15_000_000 + deposit, 1))
      |> tx_out_inline_datum(True, datum)
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(datum),
    TopUp,
    v_ref,
    tx,
  )
}

// ─── Property 3: Any non-positive TopUp fails ───────────────────────────────

test prop_topup_fails_for_non_positive_change(
  delta via fuzz.int_between(-10_000_000, 0),
) fail {
  let v_ref = mock_utxo_ref(51, 0)
  let datum = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_out(True, vault_addr, vault_val(15_000_000 + delta, 1))
      |> tx_out_inline_datum(True, datum)
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(datum),
    TopUp,
    v_ref,
    tx,
  )
}

// ─── Property 4: Charging before due time ALWAYS fails ──────────────────────

test prop_charge_always_fails_when_early(
  early_ms via fuzz.int_between(1, 600_000),
) fail {
  let v_ref = mock_utxo_ref(52, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  let t_low = due - early_ms
  let t_high = t_low + 30_000
  let new_datum = build_cip68_datum(1, 2, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, new_datum)
      |> tx_out(True, provider_addr, from_lovelace(10_000_000))
      |> required_signer_hash(True, provider_pkh)
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(old_datum),
    SingleCharge,
    v_ref,
    tx,
  )
}

// ─── Property 5: Due Charge succeeds across all cycles, delays & windows ────

test prop_charge_succeeds_across_cycles_and_delays(
  input via fuzz.tuple3(
    fuzz.int_between(1, 15),
    fuzz.int_between(0, 3_600_000),
    fuzz.int_between(0, max_tx_window_ms),
  ),
) {
  let (paid_cycles, delay_ms, window_ms) = input
  let v_ref = mock_utxo_ref(53, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, paid_cycles, due)
  let t_low = due + delay_ms
  let t_high = t_low + window_ms
  let new_cycles = paid_cycles + 1
  let fee = cycle_fee(new_cycles, base_fee)
  let new_datum = build_cip68_datum(1, new_cycles, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(30_000_000 - fee, 1))
      |> tx_out_inline_datum(True, new_datum)
      |> tx_out(True, provider_addr, from_lovelace(fee))
      |> required_signer_hash(True, provider_pkh)
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(old_datum),
    SingleCharge,
    v_ref,
    tx,
  )
}

// ─── Property 6: Batch Collect fails if Provider is short by even 1 Lovelace

test prop_batch_collect_fails_on_any_underpayment(
  shortfall via fuzz.int_between(1, 27_000_000),
) fail {
  let r1 = mock_utxo_ref(60, 0)
  let r2 = mock_utxo_ref(61, 0)
  let r3 = mock_utxo_ref(62, 0)
  let due = t0 + cycle_ms
  let t_low = due
  let t_high = due + 30_000

  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, build_cip68_datum(1, 1, due))
      |> tx_in(True, r2.transaction_id, r2.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, build_cip68_datum(2, 2, due))
      |> tx_in(True, r3.transaction_id, r3.output_index, vault_val(30_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, build_cip68_datum(3, 5, due))
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, build_cip68_datum(1, 2, t_high + cycle_ms))
      |> tx_out(True, vault_addr, vault_val(21_000_000, 2))
      |> tx_out_inline_datum(True, build_cip68_datum(2, 3, t_high + cycle_ms))
      |> tx_out(True, vault_addr, vault_val(22_000_000, 3))
      |> tx_out_inline_datum(True, build_cip68_datum(3, 6, t_high + cycle_ms))
      |> tx_out(True, provider_addr, from_lovelace(27_000_000 - shortfall))
      |> tx_out(True, attacker_addr, from_lovelace(shortfall))
      |> script_withdrawal(True, vault_policy, 0)
      |> required_signer_hash(True, provider_pkh)
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.withdraw(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Void,
    Script(vault_policy),
    tx,
  )
}
