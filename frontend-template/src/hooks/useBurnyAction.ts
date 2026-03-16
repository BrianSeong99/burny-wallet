import { useState, useCallback } from "react";
import {
  useSyncState,
} from "@miden-sdk/react";
import {
  useWallet,
  Transaction,
} from "@miden-sdk/miden-wallet-adapter";
import {
  TransactionRequestBuilder,
  Package,
  NoteScript,
  Note,
  NoteAssets,
  NoteMetadata,
  NoteRecipient,
  NoteInputs,
  NoteTag,
  NoteType,
  NoteAttachment,
  NoteExecutionHint,
  OutputNote,
  OutputNoteArray,
  AccountId,
  Felt,
  FeltArray,
  FungibleAsset,
} from "@miden-sdk/miden-sdk";
import { randomWord } from "@/lib/miden";
import {
  BURNY_PACKAGES,
  OP_FREEZE,
  OP_UNFREEZE,
  OP_ADJUST_LIMITS,
  OP_RESET_DAILY,
  OP_REVOKE,
  OP_ASSIGN,
  NETWORK_SYNC_DELAY_MS,
} from "@/config";

async function loadNoteScript(path: string): Promise<NoteScript> {
  const buf = await fetch(path).then((r) => r.arrayBuffer());
  const pkg = Package.deserialize(new Uint8Array(buf));
  return NoteScript.fromPackage(pkg);
}

function buildNote(
  script: NoteScript,
  inputs: bigint[],
  senderAccountId: AccountId,
  targetAccountId: AccountId,
  assets?: NoteAssets,
): Note {
  const serialNum = randomWord();
  const feltArray = new FeltArray(inputs.map((val) => new Felt(val)));
  const noteInputs = new NoteInputs(feltArray);
  const recipient = new NoteRecipient(serialNum, script, noteInputs);

  const tag = NoteTag.withAccountTarget(targetAccountId);
  const attachment = NoteAttachment.newNetworkAccountTarget(
    targetAccountId,
    NoteExecutionHint.always(),
  );
  const metadata = new NoteMetadata(
    senderAccountId,
    NoteType.Public,
    tag,
  ).withAttachment(attachment);

  return new Note(assets ?? new NoteAssets(), metadata, recipient);
}

export function useBurnyAction(
  walletAddress: string,
  refetch?: () => Promise<unknown>,
) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);

  const { address: senderAddress, requestTransaction } = useWallet();
  const { sync } = useSyncState();

  const submitNote = useCallback(
    async (note: Note) => {
      if (!senderAddress || !requestTransaction) return;
      setError(null);
      setIsSubmitting(true);
      try {
        const outputNote = OutputNote.full(note);
        const txRequest = new TransactionRequestBuilder()
          .withOwnOutputNotes(new OutputNoteArray([outputNote]))
          .build();

        const tx = Transaction.createCustomTransaction(
          senderAddress,
          walletAddress,
          txRequest,
        );
        await requestTransaction(tx);
        setIsSubmitting(false);

        setIsWaiting(true);
        await new Promise((r) => setTimeout(r, NETWORK_SYNC_DELAY_MS));
        await sync();
        if (refetch) await refetch();
        setIsWaiting(false);
      } catch (err) {
        setIsSubmitting(false);
        setIsWaiting(false);
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [senderAddress, requestTransaction, walletAddress, sync, refetch],
  );

  const fund = useCallback(
    async (amount: bigint, faucetAddress: string) => {
      if (!senderAddress) return;
      const script = await loadNoteScript(BURNY_PACKAGES.fund);
      const targetAccountId = AccountId.fromBech32(walletAddress);
      const senderAccountId = AccountId.fromBech32(senderAddress);
      const faucetAccountId = AccountId.fromBech32(faucetAddress);

      const asset = new FungibleAsset(faucetAccountId, amount);
      const noteAssets = new NoteAssets([asset]);

      const note = buildNote(script, [], senderAccountId, targetAccountId, noteAssets);
      await submitNote(note);
    },
    [senderAddress, walletAddress, submitNote],
  );

  const spend = useCallback(
    async (amount: bigint, recipientAddress: string) => {
      if (!senderAddress) return;
      const script = await loadNoteScript(BURNY_PACKAGES.spend);
      const targetAccountId = AccountId.fromBech32(walletAddress);
      const senderAccountId = AccountId.fromBech32(senderAddress);
      const recipientAccountId = AccountId.fromBech32(recipientAddress);

      const serialNum = randomWord();
      const serialFelts = serialNum.toFelts();
      const tag = NoteTag.withAccountTarget(recipientAccountId);

      const inputs: bigint[] = [
        amount,
        recipientAccountId.prefix().asInt(),
        recipientAccountId.suffix().asInt(),
        serialFelts[0].asInt(),
        serialFelts[1].asInt(),
        serialFelts[2].asInt(),
        serialFelts[3].asInt(),
        BigInt(tag.asU32()),
        2n, // NoteType::Private
      ];

      const note = buildNote(script, inputs, senderAccountId, targetAccountId);
      await submitNote(note);
    },
    [senderAddress, walletAddress, submitNote],
  );

  const freeze = useCallback(async () => {
    if (!senderAddress) return;
    const script = await loadNoteScript(BURNY_PACKAGES.admin);
    const targetAccountId = AccountId.fromBech32(walletAddress);
    const senderAccountId = AccountId.fromBech32(senderAddress);
    const note = buildNote(script, [OP_FREEZE], senderAccountId, targetAccountId);
    await submitNote(note);
  }, [senderAddress, walletAddress, submitNote]);

  const unfreeze = useCallback(async () => {
    if (!senderAddress) return;
    const script = await loadNoteScript(BURNY_PACKAGES.admin);
    const targetAccountId = AccountId.fromBech32(walletAddress);
    const senderAccountId = AccountId.fromBech32(senderAddress);
    const note = buildNote(script, [OP_UNFREEZE], senderAccountId, targetAccountId);
    await submitNote(note);
  }, [senderAddress, walletAddress, submitNote]);

  const sweep = useCallback(async () => {
    if (!senderAddress) return;
    const script = await loadNoteScript(BURNY_PACKAGES.sweep);
    const targetAccountId = AccountId.fromBech32(walletAddress);
    const senderAccountId = AccountId.fromBech32(senderAddress);

    const serialNum = randomWord();
    const serialFelts = serialNum.toFelts();
    const tag = NoteTag.withAccountTarget(senderAccountId);

    const inputs: bigint[] = [
      serialFelts[0].asInt(),
      serialFelts[1].asInt(),
      serialFelts[2].asInt(),
      serialFelts[3].asInt(),
      BigInt(tag.asU32()),
      2n, // NoteType::Private
    ];

    const note = buildNote(script, inputs, senderAccountId, targetAccountId);
    await submitNote(note);
  }, [senderAddress, walletAddress, submitNote]);

  const adjustLimits = useCallback(
    async (perTx: bigint, daily: bigint, total: bigint) => {
      if (!senderAddress) return;
      const script = await loadNoteScript(BURNY_PACKAGES.adjust);
      const targetAccountId = AccountId.fromBech32(walletAddress);
      const senderAccountId = AccountId.fromBech32(senderAddress);
      const inputs: bigint[] = [OP_ADJUST_LIMITS, perTx, daily, total];
      const note = buildNote(script, inputs, senderAccountId, targetAccountId);
      await submitNote(note);
    },
    [senderAddress, walletAddress, submitNote],
  );

  const resetDaily = useCallback(async () => {
    if (!senderAddress) return;
    const script = await loadNoteScript(BURNY_PACKAGES.adjust);
    const targetAccountId = AccountId.fromBech32(walletAddress);
    const senderAccountId = AccountId.fromBech32(senderAddress);
    const inputs: bigint[] = [OP_RESET_DAILY, 0n, 0n, 0n];
    const note = buildNote(script, inputs, senderAccountId, targetAccountId);
    await submitNote(note);
  }, [senderAddress, walletAddress, submitNote]);

  const revoke = useCallback(async () => {
    if (!senderAddress) return;
    const script = await loadNoteScript(BURNY_PACKAGES.access);
    const targetAccountId = AccountId.fromBech32(walletAddress);
    const senderAccountId = AccountId.fromBech32(senderAddress);
    const inputs: bigint[] = [OP_REVOKE, 0n, 0n];
    const note = buildNote(script, inputs, senderAccountId, targetAccountId);
    await submitNote(note);
  }, [senderAddress, walletAddress, submitNote]);

  const assign = useCallback(
    async (newOwnerAddress: string) => {
      if (!senderAddress) return;
      const script = await loadNoteScript(BURNY_PACKAGES.access);
      const targetAccountId = AccountId.fromBech32(walletAddress);
      const senderAccountId = AccountId.fromBech32(senderAddress);
      const ownerAccountId = AccountId.fromBech32(newOwnerAddress);
      const inputs: bigint[] = [
        OP_ASSIGN,
        ownerAccountId.prefix().asInt(),
        ownerAccountId.suffix().asInt(),
      ];
      const note = buildNote(script, inputs, senderAccountId, targetAccountId);
      await submitNote(note);
    },
    [senderAddress, walletAddress, submitNote],
  );

  return {
    fund,
    spend,
    freeze,
    unfreeze,
    sweep,
    adjustLimits,
    resetDaily,
    revoke,
    assign,
    isSubmitting,
    isWaiting,
    error,
  };
}
