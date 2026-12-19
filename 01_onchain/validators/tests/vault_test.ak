use cardano/address.{Address, Script, from_script}
use cardano/assets.{add, from_lovelace}
use cardano/certificate.{RegisterCredential}
use cardano/transaction.{Transaction}
use mocktail.{
  complete, invalid_before, invalid_hereafter, mint, mock_policy_id,
  mock_pub_key_address, mock_pub_key_hash, mock_utxo_ref, mocktail_tx,
  required_signer_hash, script_withdrawal, tx_in, tx_in_inline_datum, tx_out,
  tx_out_inline_datum,
}
use subscription/constants.{
  key_image, key_name, key_next_billing, key_paid_cycles, key_tier,
  max_tx_window_ms, tier_bronze,
}
use subscription/helpers.{
  build_cip68_datum, member_label, ref_asset_name, user_asset_name,
}
use subscription/types.{
  BatchCharge, Cancel, CancelBurn, Cip68Datum, OracleDatum, SingleCharge,
  SubscribeMint, TopUp, VaultState,
}
use subscription_vault

const provider_addr: Address = mock_pub_key_address(0, None)
const provider_pkh = mock_pub_key_hash(0)
const subscriber_addr: Address = mock_pub_key_address(1, None)
const attacker_addr: Address = mock_pub_key_address(9, None)
const attacker_pkh = mock_pub_key_hash(9)

const oracle_policy = mock_policy_id(1)
const oracle_token = "SUB_ORACLE"
const oracle_addr: Address = from_script(mock_policy_id(2))

const vault_policy = mock_policy_id(10)
const vault_addr: Address = from_script(vault_policy)
const fake_policy = mock_policy_id(88)
const junk_policy = mock_policy_id(99)

const cycle_ms = 600_000
const base_fee = 10_000_000
const t0 = 1_700_000_000_000

fn oracle_val() {
  from_lovelace(2_000_000) |> add(oracle_policy, oracle_token, 1)
}

fn vault_val(lovelace: Int, idx: Int) {
  from_lovelace(lovelace) |> add(vault_policy, ref_asset_name(idx), 1)
}

fn user_nft_val(lovelace: Int, idx: Int) {
  from_lovelace(lovelace) |> add(vault_policy, user_asset_name(idx), 1)
}

// ─── Happy Path: Subscribe ──────────────────────────────────────────────────

test test_subscribe_success() {
  let oracle_ref = mock_utxo_ref(0, 0)
  let t_low = t0
  let t_high = t0 + 60_000
  let init_datum = build_cip68_datum(1, 1, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, oracle_ref.transaction_id, oracle_ref.output_index, oracle_val(), oracle_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> mint(True, 1, vault_policy, ref_asset_name(1))
      |> mint(True, 1, vault_policy, user_asset_name(1))
      |> tx_out(True, oracle_addr, oracle_val())
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, vault_addr, vault_val(30_000_000, 1))
      |> tx_out_inline_datum(True, init_datum)
      |> tx_out(True, subscriber_addr, user_nft_val(2_000_000, 1))
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.mint(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    SubscribeMint,
    vault_policy,
    tx,
  )
}

// ─── Happy Path: TopUp (anyone can deposit) ─────────────────────────────────

test test_topup_success() {
  let v_ref = mock_utxo_ref(1, 0)
  let datum = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_out(True, vault_addr, vault_val(35_000_000, 1))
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

// ─── Happy Path: SingleCharge (Bronze -> Silver -> Gold & Late Charge) ──────

test test_single_charge_bronze_cycle2_success() {
  let v_ref = mock_utxo_ref(2, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  let t_low = due
  let t_high = due + 30_000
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

test test_single_charge_upgrade_bronze_to_silver_cycle3_success() {
  let v_ref = mock_utxo_ref(3, 0)
  let due = t0 + cycle_ms * 2
  let old_datum = build_cip68_datum(1, 2, due)
  let t_low = due + 1_000
  let t_high = due + 60_000
  // Cycle 3 -> Silver (10% off = 9 ADA)
  let new_datum = build_cip68_datum(1, 3, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(16_000_000, 1))
      |> tx_out_inline_datum(True, new_datum)
      |> tx_out(True, provider_addr, from_lovelace(9_000_000))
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

test test_single_charge_upgrade_silver_to_gold_cycle6_success() {
  let v_ref = mock_utxo_ref(4, 0)
  let due = t0 + cycle_ms * 5
  let old_datum = build_cip68_datum(1, 5, due)
  let t_low = due
  let t_high = due + 60_000
  // Cycle 6 -> Gold (20% off = 8 ADA)
  let new_datum = build_cip68_datum(1, 6, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(20_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(12_000_000, 1))
      |> tx_out_inline_datum(True, new_datum)
      |> tx_out(True, provider_addr, from_lovelace(8_000_000))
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

test test_single_charge_late_shifts_next_billing_success() {
  let v_ref = mock_utxo_ref(5, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(2, 1, due)
  // Provider is 25 minutes late (2.5 cycles missed) -> charges 1 cycle only & shifts +10 min from t_high
  let t_low = due + 1_500_000
  let t_high = t_low + 60_000
  let new_datum = build_cip68_datum(2, 2, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 2))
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

test test_single_charge_provider_pays_own_tx_fee_success() {
  let v_ref = mock_utxo_ref(6, 0)
  let p_ref = mock_utxo_ref(6, 1)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  let t_low = due
  let t_high = due + 30_000
  let new_datum = build_cip68_datum(1, 2, t_high + cycle_ms)
  let tx_fee = 300_000

  let base_tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_in(True, p_ref.transaction_id, p_ref.output_index, from_lovelace(50_000_000), provider_addr)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, new_datum)
      // Provider receives: 50 ADA change + 10 ADA revenue - 0.3 ADA tx fee = 59.7 ADA
      |> tx_out(True, provider_addr, from_lovelace(59_700_000))
      |> required_signer_hash(True, provider_pkh)
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  let tx = Transaction { ..base_tx, fee: tx_fee }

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

// ─── Happy Path: Cancel (spend + mint burn) ─────────────────────────────────

test test_cancel_spend_and_mint_success() {
  let v_ref = mock_utxo_ref(7, 0)
  let u_ref = mock_utxo_ref(7, 1)
  let datum = build_cip68_datum(3, 2, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_in(True, u_ref.transaction_id, u_ref.output_index, user_nft_val(2_000_000, 3), subscriber_addr)
      |> mint(True, -1, vault_policy, ref_asset_name(3))
      |> mint(True, -1, vault_policy, user_asset_name(3))
      |> tx_out(True, subscriber_addr, from_lovelace(26_700_000))
      |> complete()

  let spend_ok =
    subscription_vault.subscription_vault.spend(
      provider_addr,
      cycle_ms,
      base_fee,
      oracle_policy,
      oracle_addr,
      Some(datum),
      Cancel,
      v_ref,
      tx,
    )
  let mint_ok =
    subscription_vault.subscription_vault.mint(
      provider_addr,
      cycle_ms,
      base_fee,
      oracle_policy,
      oracle_addr,
      CancelBurn,
      vault_policy,
      tx,
    )
  spend_ok && mint_ok
}

// ─── Happy Path: Batch Collect (3 Mixed-Tier Vaults via Withdraw-Zero) ──────

test test_batch_collect_3_mixed_tiers_success() {
  let r1 = mock_utxo_ref(10, 0)
  let r2 = mock_utxo_ref(11, 0)
  let r3 = mock_utxo_ref(12, 0)
  let due = t0 + cycle_ms
  let t_low = due + 5_000
  let t_high = due + 65_000

  // Member #1: Cycle 1 -> 2 (Bronze, 10 ADA)
  // Member #2: Cycle 2 -> 3 (Bronze -> Silver, 9 ADA)
  // Member #3: Cycle 5 -> 6 (Silver -> Gold, 8 ADA)
  // Aggregated total = 27 ADA
  let d1_old = build_cip68_datum(1, 1, due)
  let d2_old = build_cip68_datum(2, 2, due)
  let d3_old = build_cip68_datum(3, 5, due)

  let d1_new = build_cip68_datum(1, 2, t_high + cycle_ms)
  let d2_new = build_cip68_datum(2, 3, t_high + cycle_ms)
  let d3_new = build_cip68_datum(3, 6, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, d1_old)
      |> tx_in(True, r2.transaction_id, r2.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, d2_old)
      |> tx_in(True, r3.transaction_id, r3.output_index, vault_val(30_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, d3_old)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, d1_new)
      |> tx_out(True, vault_addr, vault_val(21_000_000, 2))
      |> tx_out_inline_datum(True, d2_new)
      |> tx_out(True, vault_addr, vault_val(22_000_000, 3))
      |> tx_out_inline_datum(True, d3_new)
      |> tx_out(True, provider_addr, from_lovelace(27_000_000))
      |> script_withdrawal(True, vault_policy, 0)
      |> required_signer_hash(True, provider_pkh)
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  let s1 =
    subscription_vault.subscription_vault.spend(
      provider_addr,
      cycle_ms,
      base_fee,
      oracle_policy,
      oracle_addr,
      Some(d1_old),
      BatchCharge,
      r1,
      tx,
    )
  let s2 =
    subscription_vault.subscription_vault.spend(
      provider_addr,
      cycle_ms,
      base_fee,
      oracle_policy,
      oracle_addr,
      Some(d2_old),
      BatchCharge,
      r2,
      tx,
    )
  let s3 =
    subscription_vault.subscription_vault.spend(
      provider_addr,
      cycle_ms,
      base_fee,
      oracle_policy,
      oracle_addr,
      Some(d3_old),
      BatchCharge,
      r3,
      tx,
    )
  let w =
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
  s1 && s2 && s3 && w
}

// ─── Attack Vectors (All 10 Security Invariants Must Fail) ──────────────────

test test_attack_subscribe_wide_validity_window_fails() fail {
  let oracle_ref = mock_utxo_ref(0, 0)
  let t_low = t0
  // Window exceeds max_tx_window_ms (120_000 ms) by 1 ms -> trying to push next_billing ahead
  let t_high = t0 + max_tx_window_ms + 1
  let init_datum = build_cip68_datum(1, 1, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, oracle_ref.transaction_id, oracle_ref.output_index, oracle_val(), oracle_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> mint(True, 1, vault_policy, ref_asset_name(1))
      |> mint(True, 1, vault_policy, user_asset_name(1))
      |> tx_out(True, oracle_addr, oracle_val())
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, vault_addr, vault_val(30_000_000, 1))
      |> tx_out_inline_datum(True, init_datum)
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> invalid_before(True, t_low)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.mint(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    SubscribeMint,
    vault_policy,
    tx,
  )
}

test test_attack_subscribe_unbounded_validity_fails() fail {
  let oracle_ref = mock_utxo_ref(0, 0)
  let init_datum = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, oracle_ref.transaction_id, oracle_ref.output_index, oracle_val(), oracle_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> mint(True, 1, vault_policy, ref_asset_name(1))
      |> mint(True, 1, vault_policy, user_asset_name(1))
      |> tx_out(True, oracle_addr, oracle_val())
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, vault_addr, vault_val(30_000_000, 1))
      |> tx_out_inline_datum(True, init_datum)
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> invalid_before(True, t0)
      |> complete()

  subscription_vault.subscription_vault.mint(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    SubscribeMint,
    vault_policy,
    tx,
  )
}

test test_attack_subscribe_wrong_member_index_fails() fail {
  let oracle_ref = mock_utxo_ref(0, 0)
  let t_high = t0 + 60_000
  let init_datum = build_cip68_datum(99, 1, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, oracle_ref.transaction_id, oracle_ref.output_index, oracle_val(), oracle_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> mint(True, 1, vault_policy, ref_asset_name(99))
      |> mint(True, 1, vault_policy, user_asset_name(99))
      |> tx_out(True, oracle_addr, oracle_val())
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, vault_addr, vault_val(30_000_000, 99))
      |> tx_out_inline_datum(True, init_datum)
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> invalid_before(True, t0)
      |> invalid_hereafter(True, t_high)
      |> complete()

  subscription_vault.subscription_vault.mint(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    SubscribeMint,
    vault_policy,
    tx,
  )
}

test test_attack_topup_tamper_datum_fails() fail {
  let v_ref = mock_utxo_ref(20, 0)
  let old_datum = build_cip68_datum(1, 1, t0 + cycle_ms)
  // Attacker sneaks paid_cycles = 6 (Gold!) during TopUp
  let tampered = build_cip68_datum(1, 6, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(25_000_000, 1))
      |> tx_out_inline_datum(True, tampered)
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(old_datum),
    TopUp,
    v_ref,
    tx,
  )
}

test test_attack_topup_drain_ada_fails() fail {
  let v_ref = mock_utxo_ref(21, 0)
  let datum = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_out(True, vault_addr, vault_val(14_999_999, 1))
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

test test_attack_topup_token_injection_fails() fail {
  let v_ref = mock_utxo_ref(22, 0)
  let datum = build_cip68_datum(1, 1, t0 + cycle_ms)
  let dirty_val = vault_val(25_000_000, 1) |> add(junk_policy, "SPAM", 1)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(15_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> tx_out(True, vault_addr, dirty_val)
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

test test_attack_charge_early_by_1ms_fails() fail {
  let v_ref = mock_utxo_ref(23, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  let t_low = due - 1
  let t_high = due + 30_000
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

test test_attack_charge_late_backdate_window_fails() fail {
  let v_ref = mock_utxo_ref(24, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  // Provider tries wide window [due, due + 20 min] to backdate next_billing
  let t_low = due
  let t_high = due + 1_200_000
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

test test_attack_charge_wrong_tier_fee_overcharge_fails() fail {
  let v_ref = mock_utxo_ref(25, 0)
  let due = t0 + cycle_ms * 2
  // Cycle 2 -> Cycle 3 MUST be 9 ADA (Silver), provider tries taking 10 ADA
  let old_datum = build_cip68_datum(1, 2, due)
  let t_low = due
  let t_high = due + 30_000
  let new_datum = build_cip68_datum(1, 3, t_high + cycle_ms)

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

test test_attack_charge_unauthorized_signer_fails() fail {
  let v_ref = mock_utxo_ref(26, 0)
  let due = t0 + cycle_ms
  let old_datum = build_cip68_datum(1, 1, due)
  let t_low = due
  let t_high = due + 30_000
  let new_datum = build_cip68_datum(1, 2, t_high + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, new_datum)
      |> tx_out(True, provider_addr, from_lovelace(10_000_000))
      |> required_signer_hash(True, attacker_pkh)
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

test test_attack_charge_desync_cip68_metadata_fails() fail {
  let v_ref = mock_utxo_ref(27, 0)
  let due = t0 + cycle_ms * 2
  let old_datum = build_cip68_datum(1, 2, due)
  let t_low = due
  let t_high = due + 30_000
  let next_due = t_high + cycle_ms

  // State says paid_cycles=3 (Silver), but metadata lies and stays "Bronze"
  let name_d: Data = member_label(1)
  let img_d: Data = "ipfs://QmSubVaultBronze"
  let tier_d: Data = tier_bronze
  let cyc_d: Data = 3
  let due_d: Data = next_due
  let desync_datum =
    Cip68Datum {
      metadata: [
        Pair(key_name, name_d),
        Pair(key_image, img_d),
        Pair(key_tier, tier_d),
        Pair(key_paid_cycles, cyc_d),
        Pair(key_next_billing, due_d),
      ],
      version: 1,
      extra: VaultState {
        member_index: 1,
        paid_cycles: 3,
        next_billing: next_due,
      },
    }

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, old_datum)
      |> tx_out(True, vault_addr, vault_val(16_000_000, 1))
      |> tx_out_inline_datum(True, desync_datum)
      |> tx_out(True, provider_addr, from_lovelace(9_000_000))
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

test test_attack_single_charge_double_satisfaction_fails() fail {
  let r1 = mock_utxo_ref(28, 0)
  let r2 = mock_utxo_ref(28, 1)
  let due = t0 + cycle_ms
  let d1_old = build_cip68_datum(1, 1, due)
  let d2_old = build_cip68_datum(2, 1, due)
  let t_low = due
  let t_high = due + 30_000
  let d1_new = build_cip68_datum(1, 2, t_high + cycle_ms)
  let d2_new = build_cip68_datum(2, 2, t_high + cycle_ms)

  // Attempting to spend 2 Vaults via SingleCharge sharing a single 10 ADA payout
  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, d1_old)
      |> tx_in(True, r2.transaction_id, r2.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, d2_old)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, d1_new)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 2))
      |> tx_out_inline_datum(True, d2_new)
      |> tx_out(True, provider_addr, from_lovelace(10_000_000))
      |> tx_out(True, attacker_addr, from_lovelace(10_000_000))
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
    Some(d1_old),
    SingleCharge,
    r1,
    tx,
  )
}

test test_attack_batch_collect_double_satisfaction_underpay_fails() fail {
  let r1 = mock_utxo_ref(29, 0)
  let r2 = mock_utxo_ref(30, 0)
  let r3 = mock_utxo_ref(31, 0)
  let due = t0 + cycle_ms
  let t_low = due
  let t_high = due + 30_000

  let d1_old = build_cip68_datum(1, 1, due)
  let d2_old = build_cip68_datum(2, 2, due)
  let d3_old = build_cip68_datum(3, 5, due)

  // Only pays 10 ADA to Provider and diverts 17 ADA to attacker -> MUST FAIL
  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, d1_old)
      |> tx_in(True, r2.transaction_id, r2.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, d2_old)
      |> tx_in(True, r3.transaction_id, r3.output_index, vault_val(30_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, d3_old)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, build_cip68_datum(1, 2, t_high + cycle_ms))
      |> tx_out(True, vault_addr, vault_val(21_000_000, 2))
      |> tx_out_inline_datum(True, build_cip68_datum(2, 3, t_high + cycle_ms))
      |> tx_out(True, vault_addr, vault_val(22_000_000, 3))
      |> tx_out_inline_datum(True, build_cip68_datum(3, 6, t_high + cycle_ms))
      |> tx_out(True, provider_addr, from_lovelace(10_000_000))
      |> tx_out(True, attacker_addr, from_lovelace(17_000_000))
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

test test_attack_batch_spend_without_withdrawal_fails() fail {
  let r1 = mock_utxo_ref(32, 0)
  let d1_old = build_cip68_datum(1, 1, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, d1_old)
      |> tx_out(True, attacker_addr, from_lovelace(30_000_000))
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(d1_old),
    BatchCharge,
    r1,
    tx,
  )
}

test test_attack_batch_collect_one_vault_not_due_fails() fail {
  let r1 = mock_utxo_ref(33, 0)
  let r2 = mock_utxo_ref(34, 0)
  let due = t0 + cycle_ms
  let t_low = due
  let t_high = due + 30_000

  let d1_old = build_cip68_datum(1, 1, due)
  // Vault 2 is NOT due yet by 1 ms
  let d2_old = build_cip68_datum(2, 1, due + 1)

  let tx =
    mocktail_tx()
      |> tx_in(True, r1.transaction_id, r1.output_index, vault_val(30_000_000, 1), vault_addr)
      |> tx_in_inline_datum(True, d1_old)
      |> tx_in(True, r2.transaction_id, r2.output_index, vault_val(30_000_000, 2), vault_addr)
      |> tx_in_inline_datum(True, d2_old)
      |> tx_out(True, vault_addr, vault_val(20_000_000, 1))
      |> tx_out_inline_datum(True, build_cip68_datum(1, 2, t_high + cycle_ms))
      |> tx_out(True, vault_addr, vault_val(20_000_000, 2))
      |> tx_out_inline_datum(True, build_cip68_datum(2, 2, t_high + cycle_ms))
      |> tx_out(True, provider_addr, from_lovelace(20_000_000))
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

test test_attack_cancel_partial_burn_only_100_fails() fail {
  let v_ref = mock_utxo_ref(35, 0)
  let datum = build_cip68_datum(3, 2, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> mint(True, -1, vault_policy, ref_asset_name(3))
      |> tx_out(True, attacker_addr, from_lovelace(24_700_000))
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(datum),
    Cancel,
    v_ref,
    tx,
  )
}

test test_attack_cancel_fake_policy_user_nft_fails() fail {
  let v_ref = mock_utxo_ref(36, 0)
  let datum = build_cip68_datum(3, 2, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> mint(True, -1, vault_policy, ref_asset_name(3))
      |> mint(True, -1, fake_policy, user_asset_name(3))
      |> tx_out(True, attacker_addr, from_lovelace(24_700_000))
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(datum),
    Cancel,
    v_ref,
    tx,
  )
}

test test_attack_cancel_wrong_index_user_nft_fails() fail {
  let v_ref = mock_utxo_ref(37, 0)
  let datum = build_cip68_datum(3, 2, t0 + cycle_ms)

  let tx =
    mocktail_tx()
      |> tx_in(True, v_ref.transaction_id, v_ref.output_index, vault_val(25_000_000, 3), vault_addr)
      |> tx_in_inline_datum(True, datum)
      |> mint(True, -1, vault_policy, ref_asset_name(3))
      |> mint(True, -1, vault_policy, user_asset_name(4))
      |> tx_out(True, attacker_addr, from_lovelace(24_700_000))
      |> complete()

  subscription_vault.subscription_vault.spend(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Some(datum),
    Cancel,
    v_ref,
    tx,
  )
}

test test_publish_register_credential_by_provider_succeeds() {
  let tx =
    mocktail_tx()
      |> required_signer_hash(True, provider_pkh)
      |> complete()

  subscription_vault.subscription_vault.publish(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Void,
    RegisterCredential { credential: Script(vault_policy), deposit: Never },
    tx,
  )
}

test test_attack_publish_without_provider_signature_fails() fail {
  let tx =
    mocktail_tx()
      |> required_signer_hash(True, attacker_pkh)
      |> complete()

  subscription_vault.subscription_vault.publish(
    provider_addr,
    cycle_ms,
    base_fee,
    oracle_policy,
    oracle_addr,
    Void,
    RegisterCredential { credential: Script(vault_policy), deposit: Never },
    tx,
  )
}
