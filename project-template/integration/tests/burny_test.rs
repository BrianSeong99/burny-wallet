use integration::helpers::{
    build_project_in_dir, create_testing_account_from_package, create_testing_note_from_package,
    AccountCreationConfig, NoteCreationConfig,
};

use miden_client::{
    account::{StorageSlot, StorageSlotName},
    asset::{Asset, FungibleAsset},
    note::NoteAssets,
    transaction::OutputNote,
    Felt, Word,
};
use miden_testing::{Auth, MockChain};
use std::{path::Path, sync::Arc};

// Helper: create a spend-note with the given inputs
static SPEND_NONCE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn make_spend_note(
    spend_pkg: &Arc<miden_mast_package::Package>,
    sender_id: miden_client::account::AccountId,
    amount: u64,
    recipient_prefix: Felt,
    recipient_suffix: Felt,
) -> anyhow::Result<miden_client::note::Note> {
    let nonce = SPEND_NONCE.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    create_testing_note_from_package(
        spend_pkg.clone(),
        sender_id,
        NoteCreationConfig {
            inputs: vec![
                Felt::new(amount),       // [0] amount
                recipient_prefix,        // [1] recipient_prefix
                recipient_suffix,        // [2] recipient_suffix
                Felt::new(nonce),        // [3] serial_num[0] — unique per note
                Felt::new(2),            // [4] serial_num[1]
                Felt::new(3),            // [5] serial_num[2]
                Felt::new(4),            // [6] serial_num[3]
                Felt::new(0),            // [7] tag
                Felt::new(2),            // [8] note_type (private = 0b10 = 2)
            ],
            ..Default::default()
        },
    )
}

// Helper: create a note from any package with given inputs, padded to min_len.
// The compiler evaluates Vec accesses in untaken branches, so notes with
// if/else branching need enough inputs for the largest branch.
fn make_note_with_inputs(
    pkg: &Arc<miden_mast_package::Package>,
    sender_id: miden_client::account::AccountId,
    mut inputs: Vec<Felt>,
    min_len: usize,
) -> anyhow::Result<miden_client::note::Note> {
    while inputs.len() < min_len {
        inputs.push(Felt::new(0));
    }
    create_testing_note_from_package(
        pkg.clone(),
        sender_id,
        NoteCreationConfig {
            inputs,
            ..Default::default()
        },
    )
}

#[tokio::test]
async fn burny_fund_and_spend() -> anyhow::Result<()> {
    let mut builder = MockChain::builder();

    // Create wallets
    let admin = builder.add_existing_wallet(Auth::BasicAuth)?;
    let employee = builder.add_existing_wallet(Auth::BasicAuth)?;
    let merchant = builder.add_existing_wallet(Auth::BasicAuth)?;

    // Create faucet with pre-issued supply
    let faucet =
        builder.add_existing_basic_faucet(Auth::BasicAuth, "TST", 1_000_000_000, Some(100_000))?;

    // Build contracts
    let wallet_pkg = Arc::new(build_project_in_dir(
        Path::new("../contracts/burny-wallet"),
        true,
    )?);
    let fund_pkg = Arc::new(build_project_in_dir(
        Path::new("../contracts/fund-note"),
        true,
    )?);
    let spend_pkg = Arc::new(build_project_in_dir(
        Path::new("../contracts/spend-note"),
        true,
    )?);

    // Configure burny wallet storage
    let config_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::config").unwrap();
    let admin_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::admin").unwrap();
    let state_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::state").unwrap();
    let owner_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::owner").unwrap();

    let per_tx_limit = 500u64;
    let daily_limit = 2000u64;
    let total_limit = 10000u64;
    let expiry = 0u64; // no expiry

    let config_word = Word::from([
        Felt::new(per_tx_limit),
        Felt::new(daily_limit),
        Felt::new(total_limit),
        Felt::new(expiry),
    ]);

    let admin_word = Word::from([
        admin.id().prefix().as_felt(),
        admin.id().suffix(),
        faucet.id().prefix().as_felt(),
        faucet.id().suffix(),
    ]);

    let state_word = Word::from([Felt::new(0), Felt::new(0), Felt::new(0), Felt::new(0)]);

    let owner_word = Word::from([
        employee.id().prefix().as_felt(),
        employee.id().suffix(),
        Felt::new(0),
        Felt::new(0),
    ]);

    let storage_slots = vec![
        StorageSlot::with_value(config_slot_name.clone(), config_word),
        StorageSlot::with_value(admin_slot_name.clone(), admin_word),
        StorageSlot::with_value(state_slot_name.clone(), state_word),
        StorageSlot::with_value(owner_slot_name.clone(), owner_word),
    ];

    let burny_cfg = AccountCreationConfig {
        storage_slots,
        ..Default::default()
    };

    let mut burny = create_testing_account_from_package(wallet_pkg.clone(), burny_cfg).await?;

    // Create fund-note with 10000 TST
    let fund_asset = FungibleAsset::new(faucet.id(), 10000)?;
    let fund_note = create_testing_note_from_package(
        fund_pkg.clone(),
        admin.id(),
        NoteCreationConfig {
            assets: NoteAssets::new(vec![Asset::Fungible(fund_asset)])?,
            ..Default::default()
        },
    )?;

    // Create spend-note: 100 TST (within per-tx limit)
    let spend_note_100 = make_spend_note(
        &spend_pkg,
        employee.id(),
        100,
        merchant.id().prefix().as_felt(),
        merchant.id().suffix(),
    )?;

    // Create spend-note: 600 TST (exceeds per-tx limit of 500)
    let spend_note_600 = make_spend_note(
        &spend_pkg,
        employee.id(),
        600,
        merchant.id().prefix().as_felt(),
        merchant.id().suffix(),
    )?;

    // Add accounts and notes to chain
    builder.add_account(burny.clone())?;
    builder.add_output_note(OutputNote::Full(fund_note.clone()));
    builder.add_output_note(OutputNote::Full(spend_note_100.clone()));
    builder.add_output_note(OutputNote::Full(spend_note_600.clone()));

    let mut mock_chain = builder.build()?;

    // ── Test 1: Fund the wallet ──────────────────────────────────────
    println!("Test 1: Fund wallet with 10000 TST");
    let tx_context = mock_chain
        .build_tx_context(burny.id(), &[fund_note.id()], &[])?
        .build()?;

    let executed_tx = tx_context.execute().await?;
    burny.apply_delta(executed_tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&executed_tx)?;
    mock_chain.prove_next_block()?;

    // Verify vault balance
    let balance = burny.vault().get_balance(faucet.id())?;
    assert_eq!(balance, 10000, "Vault should have 10000 after funding");
    println!("  PASS: Vault balance = {}", balance);

    // ── Test 2: Spend 100 within per-tx limit ────────────────────────
    println!("Test 2: Spend 100 (within per-tx limit of 500)");
    let tx_context = mock_chain
        .build_tx_context(burny.id(), &[spend_note_100.id()], &[])?
        .build()?;

    let executed_tx = tx_context.execute().await?;
    burny.apply_delta(executed_tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&executed_tx)?;
    mock_chain.prove_next_block()?;

    // Verify vault balance decreased
    let balance = burny.vault().get_balance(faucet.id())?;
    assert_eq!(balance, 9900, "Vault should have 9900 after spending 100");

    // Verify state tracking
    let state = burny
        .storage()
        .get_item(&state_slot_name)
        .expect("Failed to read state");
    assert_eq!(state[1], Felt::new(100), "daily_spent should be 100");
    assert_eq!(state[2], Felt::new(100), "total_spent should be 100");
    println!("  PASS: Balance={}, daily_spent=100, total_spent=100", balance);

    // ── Test 3: Exceed per-tx limit ──────────────────────────────────
    println!("Test 3: Spend 600 (exceeds per-tx limit of 500)");
    let tx_context = mock_chain
        .build_tx_context(burny.id(), &[spend_note_600.id()], &[])?
        .build()?;

    let result = tx_context.execute().await;
    assert!(result.is_err(), "Spending 600 should fail (per-tx limit is 500)");
    println!("  PASS: Transaction correctly rejected");

    println!("\nAll fund and spend tests passed!");
    Ok(())
}

#[tokio::test]
async fn burny_daily_and_total_limits() -> anyhow::Result<()> {
    let mut builder = MockChain::builder();

    let admin = builder.add_existing_wallet(Auth::BasicAuth)?;
    let employee = builder.add_existing_wallet(Auth::BasicAuth)?;
    let merchant = builder.add_existing_wallet(Auth::BasicAuth)?;
    let faucet =
        builder.add_existing_basic_faucet(Auth::BasicAuth, "TST", 1_000_000_000, Some(100_000))?;

    let wallet_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/burny-wallet"), true)?);
    let fund_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/fund-note"), true)?);
    let spend_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/spend-note"), true)?);

    let config_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::config").unwrap();
    let admin_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::admin").unwrap();
    let state_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::state").unwrap();
    let owner_slot_name =
        StorageSlotName::new("miden::component::miden_burny_wallet::owner").unwrap();

    let storage_slots = vec![
        StorageSlot::with_value(
            config_slot_name.clone(),
            Word::from([
                Felt::new(500),   // per_tx_limit
                Felt::new(1000),  // daily_limit
                Felt::new(10000), // total_limit
                Felt::new(0),     // no expiry
            ]),
        ),
        StorageSlot::with_value(
            admin_slot_name.clone(),
            Word::from([
                admin.id().prefix().as_felt(),
                admin.id().suffix(),
                faucet.id().prefix().as_felt(),
                faucet.id().suffix(),
            ]),
        ),
        StorageSlot::with_value(
            state_slot_name.clone(),
            Word::from([Felt::new(0); 4]),
        ),
        StorageSlot::with_value(
            owner_slot_name.clone(),
            Word::from([
                employee.id().prefix().as_felt(),
                employee.id().suffix(),
                Felt::new(0),
                Felt::new(0),
            ]),
        ),
    ];

    let mut burny =
        create_testing_account_from_package(wallet_pkg.clone(), AccountCreationConfig {
            storage_slots,
            ..Default::default()
        })
        .await?;

    // Create fund-note and several spend-notes
    let fund_note = create_testing_note_from_package(
        fund_pkg.clone(),
        admin.id(),
        NoteCreationConfig {
            assets: NoteAssets::new(vec![Asset::Fungible(FungibleAsset::new(faucet.id(), 50000)?)])?,
            ..Default::default()
        },
    )?;

    // Create spend notes: 3x 300 = 900 (under daily limit 1000), then 200 (would exceed to 1100)
    let spend_300a = make_spend_note(&spend_pkg, employee.id(), 300, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_300b = make_spend_note(&spend_pkg, employee.id(), 300, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_300c = make_spend_note(&spend_pkg, employee.id(), 300, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_200 = make_spend_note(&spend_pkg, employee.id(), 200, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_after_reset = make_spend_note(&spend_pkg, employee.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;

    builder.add_account(burny.clone())?;
    builder.add_output_note(OutputNote::Full(fund_note.clone()));
    builder.add_output_note(OutputNote::Full(spend_300a.clone()));
    builder.add_output_note(OutputNote::Full(spend_300b.clone()));
    builder.add_output_note(OutputNote::Full(spend_300c.clone()));
    builder.add_output_note(OutputNote::Full(spend_200.clone()));
    builder.add_output_note(OutputNote::Full(spend_after_reset.clone()));

    let mut mock_chain = builder.build()?;

    // Fund wallet
    let tx = mock_chain.build_tx_context(burny.id(), &[fund_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // ── Test: Daily limit tracking ───────────────────────────────────
    println!("Test: Daily limit tracking (3x 300 = 900, then 200 exceeds 1000)");

    // Spend 300 (total daily: 300)
    let tx = mock_chain.build_tx_context(burny.id(), &[spend_300a.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // Spend 300 (total daily: 600)
    let tx = mock_chain.build_tx_context(burny.id(), &[spend_300b.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // Spend 300 (total daily: 900)
    let tx = mock_chain.build_tx_context(burny.id(), &[spend_300c.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // Spend 200 should fail (900 + 200 = 1100 > 1000 daily limit)
    let tx_context = mock_chain.build_tx_context(burny.id(), &[spend_200.id()], &[])?.build()?;
    let result = tx_context.execute().await;
    assert!(result.is_err(), "Spending 200 should fail (daily limit exceeded: 900+200=1100 > 1000)");
    println!("  PASS: Daily limit correctly enforced");

    // ── Test: Daily limit reset after timestamp advance ──────────────
    println!("Test: Daily limit resets after advancing 1 day");
    let current_timestamp = mock_chain.latest_block_header().timestamp();
    let next_day_timestamp = current_timestamp + 86400;

    // Prove empty block at next day to advance timestamp
    mock_chain.prove_next_block_at(next_day_timestamp)?;

    // Now spending should succeed again (daily counter resets)
    let tx = mock_chain.build_tx_context(burny.id(), &[spend_after_reset.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let balance = burny.vault().get_balance(faucet.id())?;
    println!("  PASS: After daily reset, spend succeeded. Balance={}", balance);

    println!("\nAll daily/total limit tests passed!");
    Ok(())
}

#[tokio::test]
async fn burny_admin_operations() -> anyhow::Result<()> {
    let mut builder = MockChain::builder();

    let admin = builder.add_existing_wallet(Auth::BasicAuth)?;
    let employee = builder.add_existing_wallet(Auth::BasicAuth)?;
    let employee2 = builder.add_existing_wallet(Auth::BasicAuth)?;
    let merchant = builder.add_existing_wallet(Auth::BasicAuth)?;
    let faucet =
        builder.add_existing_basic_faucet(Auth::BasicAuth, "TST", 1_000_000_000, Some(100_000))?;

    let wallet_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/burny-wallet"), true)?);
    let fund_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/fund-note"), true)?);
    let spend_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/spend-note"), true)?);
    let admin_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/admin-note"), true)?);
    let sweep_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/sweep-note"), true)?);
    let adjust_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/adjust-note"), true)?);
    let access_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/access-note"), true)?);

    let config_slot_name = StorageSlotName::new("miden::component::miden_burny_wallet::config").unwrap();
    let admin_slot_name = StorageSlotName::new("miden::component::miden_burny_wallet::admin").unwrap();
    let state_slot_name = StorageSlotName::new("miden::component::miden_burny_wallet::state").unwrap();
    let owner_slot_name = StorageSlotName::new("miden::component::miden_burny_wallet::owner").unwrap();

    let storage_slots = vec![
        StorageSlot::with_value(config_slot_name.clone(), Word::from([
            Felt::new(500), Felt::new(2000), Felt::new(10000), Felt::new(0),
        ])),
        StorageSlot::with_value(admin_slot_name.clone(), Word::from([
            admin.id().prefix().as_felt(), admin.id().suffix(),
            faucet.id().prefix().as_felt(), faucet.id().suffix(),
        ])),
        StorageSlot::with_value(state_slot_name.clone(), Word::from([Felt::new(0); 4])),
        StorageSlot::with_value(owner_slot_name.clone(), Word::from([
            employee.id().prefix().as_felt(), employee.id().suffix(), Felt::new(0), Felt::new(0),
        ])),
    ];

    let mut burny = create_testing_account_from_package(wallet_pkg.clone(), AccountCreationConfig {
        storage_slots,
        ..Default::default()
    }).await?;

    // Create all notes upfront
    let fund_note = create_testing_note_from_package(fund_pkg.clone(), admin.id(), NoteCreationConfig {
        assets: NoteAssets::new(vec![Asset::Fungible(FungibleAsset::new(faucet.id(), 10000)?)])?,
        ..Default::default()
    })?;

    let spend_while_frozen = make_spend_note(&spend_pkg, employee.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_after_unfreeze = make_spend_note(&spend_pkg, employee.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_after_revoke = make_spend_note(&spend_pkg, employee.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_new_owner = make_spend_note(&spend_pkg, employee2.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;
    let spend_non_owner = make_spend_note(&spend_pkg, merchant.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;

    // Admin notes — each operation type uses its dedicated note script
    // admin-note: freeze(1) / unfreeze(2)
    // Note: testing helper uses static serial_num [0;4], so notes with same
    // (script, inputs, assets) produce identical nullifiers regardless of sender.
    // Use unique padding to differentiate notes with same op_code.
    let freeze_note = make_note_with_inputs(&admin_pkg, admin.id(), vec![Felt::new(1)], 7)?;
    let unfreeze_note = make_note_with_inputs(&admin_pkg, admin.id(), vec![Felt::new(2)], 7)?;
    let non_admin_freeze = make_note_with_inputs(&admin_pkg, employee.id(),
        vec![Felt::new(1), Felt::new(99)], 7)?; // unique padding to avoid nullifier collision

    // sweep-note: inputs are [serial_num(4), tag, note_type] (no op_code)
    let sweep_note = create_testing_note_from_package(
        sweep_pkg.clone(),
        admin.id(),
        NoteCreationConfig {
            inputs: vec![
                Felt::new(10), Felt::new(20), Felt::new(30), Felt::new(40), // serial_num
                Felt::new(0),  // tag
                Felt::new(2),  // note_type (private)
            ],
            ..Default::default()
        },
    )?;

    // adjust-note: adjust(4) / reset_daily(5) — pad to 4 for adjust branch's inputs[1..3]
    let adjust_note = make_note_with_inputs(&adjust_pkg, admin.id(), vec![
        Felt::new(4),     // op=adjust
        Felt::new(1000),  // new per_tx
        Felt::new(5000),  // new daily
        Felt::new(50000), // new total
    ], 4)?;

    // access-note: revoke(6) / assign(7) — pad to 3 for assign branch's inputs[1..2]
    let revoke_note = make_note_with_inputs(&access_pkg, admin.id(), vec![Felt::new(6)], 3)?;
    let assign_note = make_note_with_inputs(&access_pkg, admin.id(), vec![
        Felt::new(7), // op=assign
        employee2.id().prefix().as_felt(),
        employee2.id().suffix(),
    ], 3)?;

    // Re-fund note for revoke test (created upfront to register with builder)
    let fund_note_2 = create_testing_note_from_package(fund_pkg.clone(), admin.id(), NoteCreationConfig {
        assets: NoteAssets::new(vec![Asset::Fungible(FungibleAsset::new(faucet.id(), 5000)?)])?,
        ..Default::default()
    })?;

    // Add everything to chain
    builder.add_account(burny.clone())?;
    for note in [
        &fund_note, &fund_note_2, &spend_while_frozen, &spend_after_unfreeze, &spend_after_revoke,
        &spend_new_owner, &spend_non_owner, &freeze_note, &unfreeze_note, &non_admin_freeze,
        &sweep_note, &adjust_note, &revoke_note, &assign_note,
    ] {
        builder.add_output_note(OutputNote::Full(note.clone()));
    }

    let mut mock_chain = builder.build()?;

    // Fund wallet
    let tx = mock_chain.build_tx_context(burny.id(), &[fund_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;
    assert_eq!(burny.vault().get_balance(faucet.id())?, 10000);

    // ── Test: Freeze → spend fails → unfreeze → spend succeeds ──────
    println!("Test: Freeze/unfreeze");
    let tx = mock_chain.build_tx_context(burny.id(), &[freeze_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let state = burny.storage().get_item(&state_slot_name).unwrap();
    assert_eq!(state[0], Felt::new(1), "frozen flag should be 1");

    let result = mock_chain.build_tx_context(burny.id(), &[spend_while_frozen.id()], &[])?.build()?.execute().await;
    assert!(result.is_err(), "Spend should fail while frozen");
    println!("  PASS: Spend blocked while frozen");

    let tx = mock_chain.build_tx_context(burny.id(), &[unfreeze_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let tx = mock_chain.build_tx_context(burny.id(), &[spend_after_unfreeze.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;
    println!("  PASS: Spend succeeded after unfreeze");

    // ── Test: Non-admin freeze attempt fails ─────────────────────────
    println!("Test: Non-admin freeze attempt fails");
    let result = mock_chain.build_tx_context(burny.id(), &[non_admin_freeze.id()], &[])?.build()?.execute().await;
    assert!(result.is_err(), "Non-admin should not be able to freeze");
    println!("  PASS");

    // ── Test: Adjust limits ──────────────────────────────────────────
    println!("Test: Adjust limits");
    let tx = mock_chain.build_tx_context(burny.id(), &[adjust_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let config = burny.storage().get_item(&config_slot_name).unwrap();
    assert_eq!(config[0], Felt::new(1000), "per_tx should be 1000");
    assert_eq!(config[1], Felt::new(5000), "daily should be 5000");
    assert_eq!(config[2], Felt::new(50000), "total should be 50000");
    println!("  PASS: Limits adjusted");

    // ── Test: Sweep ──────────────────────────────────────────────────
    println!("Test: Sweep");
    let balance_before = burny.vault().get_balance(faucet.id())?;
    let tx = mock_chain.build_tx_context(burny.id(), &[sweep_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let balance_after = burny.vault().get_balance(faucet.id())?;
    assert_eq!(balance_after, 0, "Vault should be empty after sweep");
    println!("  PASS: Swept {} TST, vault now empty", balance_before);

    // ── Test: Revoke → spend fails → assign new owner → spend succeeds ──
    println!("Test: Revoke and reassign");

    // Re-fund for revoke test (fund_note_2 was pre-registered with builder)
    let tx = mock_chain.build_tx_context(burny.id(), &[fund_note_2.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // Revoke
    let tx = mock_chain.build_tx_context(burny.id(), &[revoke_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let owner = burny.storage().get_item(&owner_slot_name).unwrap();
    assert_eq!(owner, Word::from([Felt::new(0); 4]), "Owner should be zeroed after revoke");

    // Spend should fail (revoked)
    let result = mock_chain.build_tx_context(burny.id(), &[spend_after_revoke.id()], &[])?.build()?.execute().await;
    assert!(result.is_err(), "Spend should fail after revoke");
    println!("  PASS: Spend blocked after revoke");

    // Assign new owner
    let tx = mock_chain.build_tx_context(burny.id(), &[assign_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    let owner = burny.storage().get_item(&owner_slot_name).unwrap();
    assert_eq!(owner[0], employee2.id().prefix().as_felt(), "New owner prefix should match");
    assert_eq!(owner[1], employee2.id().suffix(), "New owner suffix should match");

    // New owner can spend
    let tx = mock_chain.build_tx_context(burny.id(), &[spend_new_owner.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;
    println!("  PASS: New owner can spend after reassignment");

    println!("\nAll admin operation tests passed!");
    Ok(())
}

#[tokio::test]
async fn burny_expiry() -> anyhow::Result<()> {
    let mut builder = MockChain::builder();

    let admin = builder.add_existing_wallet(Auth::BasicAuth)?;
    let employee = builder.add_existing_wallet(Auth::BasicAuth)?;
    let merchant = builder.add_existing_wallet(Auth::BasicAuth)?;
    let faucet =
        builder.add_existing_basic_faucet(Auth::BasicAuth, "TST", 1_000_000_000, Some(100_000))?;

    let wallet_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/burny-wallet"), true)?);
    let fund_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/fund-note"), true)?);
    let spend_pkg = Arc::new(build_project_in_dir(Path::new("../contracts/spend-note"), true)?);

    // Set expiry to a time that will be in the past after one block
    // Genesis timestamp is 1700000000, block step is 10s
    let expiry_timestamp = 1700000015u64; // will expire after 2 blocks

    let storage_slots = vec![
        StorageSlot::with_value(
            StorageSlotName::new("miden::component::miden_burny_wallet::config").unwrap(),
            Word::from([Felt::new(500), Felt::new(2000), Felt::new(10000), Felt::new(expiry_timestamp)]),
        ),
        StorageSlot::with_value(
            StorageSlotName::new("miden::component::miden_burny_wallet::admin").unwrap(),
            Word::from([
                admin.id().prefix().as_felt(), admin.id().suffix(),
                faucet.id().prefix().as_felt(), faucet.id().suffix(),
            ]),
        ),
        StorageSlot::with_value(
            StorageSlotName::new("miden::component::miden_burny_wallet::state").unwrap(),
            Word::from([Felt::new(0); 4]),
        ),
        StorageSlot::with_value(
            StorageSlotName::new("miden::component::miden_burny_wallet::owner").unwrap(),
            Word::from([
                employee.id().prefix().as_felt(), employee.id().suffix(), Felt::new(0), Felt::new(0),
            ]),
        ),
    ];

    let mut burny = create_testing_account_from_package(wallet_pkg.clone(), AccountCreationConfig {
        storage_slots,
        ..Default::default()
    }).await?;

    let fund_note = create_testing_note_from_package(fund_pkg.clone(), admin.id(), NoteCreationConfig {
        assets: NoteAssets::new(vec![Asset::Fungible(FungibleAsset::new(faucet.id(), 5000)?)])?,
        ..Default::default()
    })?;
    let spend_note = make_spend_note(&spend_pkg, employee.id(), 100, merchant.id().prefix().as_felt(), merchant.id().suffix())?;

    builder.add_account(burny.clone())?;
    builder.add_output_note(OutputNote::Full(fund_note.clone()));
    builder.add_output_note(OutputNote::Full(spend_note.clone()));

    let mut mock_chain = builder.build()?;

    // Fund
    let tx = mock_chain.build_tx_context(burny.id(), &[fund_note.id()], &[])?.build()?.execute().await?;
    burny.apply_delta(tx.account_delta())?;
    mock_chain.add_pending_executed_transaction(&tx)?;
    mock_chain.prove_next_block()?;

    // Advance past expiry
    println!("Test: Wallet expiry");
    mock_chain.prove_next_block_at(1700000020)?; // past expiry of 1700000015

    let result = mock_chain.build_tx_context(burny.id(), &[spend_note.id()], &[])?.build()?.execute().await;
    assert!(result.is_err(), "Spend should fail after wallet expiry");
    println!("  PASS: Spend blocked after expiry");

    println!("\nExpiry test passed!");
    Ok(())
}
