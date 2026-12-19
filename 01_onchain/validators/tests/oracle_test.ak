use cardano/address.{Address, from_script}
use cardano/assets.{add, from_lovelace}
use mocktail.{
  complete, mint, mock_policy_id, mock_pub_key_address, mock_pub_key_hash,
  mock_utxo_ref, mocktail_tx, required_signer_hash, tx_in, tx_in_inline_datum,
  tx_out, tx_out_inline_datum,
}
use one_shot
use oracle
use subscription/types.{
  BurnOracle, MintOracle, NextMember, OracleDatum, StopOracle,
}

const oracle_policy = mock_policy_id(1)
const oracle_token = "SUB_ORACLE"
const junk_policy = mock_policy_id(99)
const oracle_script_addr: Address = from_script(mock_policy_id(2))
const provider_addr: Address = mock_pub_key_address(0, None)
const provider_pkh = mock_pub_key_hash(0)
const attacker_pkh = mock_pub_key_hash(9)
const base_fee = 10_000_000

fn oracle_value(lovelace: Int) {
  from_lovelace(lovelace) |> add(oracle_policy, oracle_token, 1)
}

// ─── One-Shot Minting Policy ────────────────────────────────────────────────

test test_one_shot_mint_success() {
  let seed_ref = mock_utxo_ref(0, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, seed_ref.transaction_id, seed_ref.output_index, from_lovelace(5_000_000), provider_addr)
      |> mint(True, 1, oracle_policy, oracle_token)
      |> complete()

  one_shot.one_shot.mint(seed_ref, MintOracle, oracle_policy, tx)
}

test test_one_shot_mint_fail_missing_seed_utxo() fail {
  let seed_ref = mock_utxo_ref(0, 0)
  let other_ref = mock_utxo_ref(1, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, other_ref.transaction_id, other_ref.output_index, from_lovelace(5_000_000), provider_addr)
      |> mint(True, 1, oracle_policy, oracle_token)
      |> complete()

  one_shot.one_shot.mint(seed_ref, MintOracle, oracle_policy, tx)
}

test test_one_shot_mint_fail_quantity_two() fail {
  let seed_ref = mock_utxo_ref(0, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, seed_ref.transaction_id, seed_ref.output_index, from_lovelace(5_000_000), provider_addr)
      |> mint(True, 2, oracle_policy, oracle_token)
      |> complete()

  one_shot.one_shot.mint(seed_ref, MintOracle, oracle_policy, tx)
}

test test_one_shot_burn_success() {
  let seed_ref = mock_utxo_ref(0, 0)
  let tx =
    mocktail_tx()
      |> mint(True, -1, oracle_policy, oracle_token)
      |> complete()

  one_shot.one_shot.mint(seed_ref, BurnOracle, oracle_policy, tx)
}

// ─── Oracle Counter Spend Validator ─────────────────────────────────────────

test test_oracle_next_member_success() {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> tx_out(True, oracle_script_addr, oracle_value(2_000_000))
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 1 }),
    NextMember,
    own_ref,
    tx,
  )
}

test test_oracle_next_member_fail_skip_index() fail {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> tx_out(True, oracle_script_addr, oracle_value(2_000_000))
      |> tx_out_inline_datum(True, OracleDatum { next_index: 3 })
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 1 }),
    NextMember,
    own_ref,
    tx,
  )
}

test test_oracle_next_member_fail_unpaid_provider_fee() fail {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> tx_out(True, oracle_script_addr, oracle_value(2_000_000))
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, provider_addr, from_lovelace(base_fee - 1))
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 1 }),
    NextMember,
    own_ref,
    tx,
  )
}

test test_oracle_next_member_fail_junk_token_injection() fail {
  let own_ref = mock_utxo_ref(2, 0)
  let polluted_value = oracle_value(2_000_000) |> add(junk_policy, "JUNK", 1)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> tx_out(True, oracle_script_addr, polluted_value)
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 1 }),
    NextMember,
    own_ref,
    tx,
  )
}

test test_oracle_next_member_fail_drain_ada() fail {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 1 })
      |> tx_out(True, oracle_script_addr, oracle_value(1_500_000))
      |> tx_out_inline_datum(True, OracleDatum { next_index: 2 })
      |> tx_out(True, provider_addr, from_lovelace(base_fee))
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 1 }),
    NextMember,
    own_ref,
    tx,
  )
}

test test_oracle_stop_success() {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 5 })
      |> mint(True, -1, oracle_policy, oracle_token)
      |> required_signer_hash(True, provider_pkh)
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 5 }),
    StopOracle,
    own_ref,
    tx,
  )
}

test test_oracle_stop_fail_unauthorized() fail {
  let own_ref = mock_utxo_ref(2, 0)
  let tx =
    mocktail_tx()
      |> tx_in(True, own_ref.transaction_id, own_ref.output_index, oracle_value(2_000_000), oracle_script_addr)
      |> tx_in_inline_datum(True, OracleDatum { next_index: 5 })
      |> mint(True, -1, oracle_policy, oracle_token)
      |> required_signer_hash(True, attacker_pkh)
      |> complete()

  oracle.oracle.spend(
    oracle_policy,
    provider_addr,
    base_fee,
    Some(OracleDatum { next_index: 5 }),
    StopOracle,
    own_ref,
    tx,
  )
}
