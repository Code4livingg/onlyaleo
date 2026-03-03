import { env } from "../config/env.js";
import { sha256Hex } from "../utils/crypto.js";
import type { ExplorerTransition, ExplorerTransitionIO, ExplorerTx } from "./aleoExplorerService.js";
import { extractFeePayerAddress, fetchExplorerTx, isExecuteTx } from "./aleoExplorerService.js";

export interface SubscriptionProofInput {
  creatorFieldId: string;
  proveTxId?: string;
  walletAddressHint?: string;
}

export interface ContentAccessProofInput {
  contentFieldId: string;
  proveTxId?: string;
  walletAddressHint?: string;
}

export interface VerifiedOwnership {
  walletHash: string;
  resourceFieldId: string;
  provedByTxId?: string;
}

export interface SubscriptionPaymentInput {
  creatorFieldId: string;
  purchaseTxId?: string;
  walletAddressHint?: string;
  expectedPriceMicrocredits?: bigint;
}

export interface PpvPaymentInput {
  contentFieldId: string;
  purchaseTxId?: string;
  walletAddressHint?: string;
  expectedPriceMicrocredits?: bigint;
}

const toFieldLiteral = (value: string): string => (value.endsWith("field") ? value : `${value}field`);
const toU64Literal = (value: bigint): string => `${value}u64`;

const normalizeLiteral = (value: string): string => value.trim().replace(/\.(public|private)$/i, "");

const includesLiteral = (values: string[], expected: string): boolean => {
  const normalizedExpected = normalizeLiteral(expected);
  return values.some((value) => normalizeLiteral(value) === normalizedExpected);
};

const hasUnsignedIntegerLiteral = (values: string[]): boolean => {
  return values.some((value) => /^\d+u(8|16|32|64|128)$/i.test(normalizeLiteral(value)));
};

const walletHash = (walletAddress: string): string => sha256Hex(walletAddress.toLowerCase());

const resolveWalletAddress = (value?: string): string => {
  if (!value) throw new Error("Missing wallet address (cannot bind session)");
  return value;
};

const txAppearsAccepted = (tx: ExplorerTx): boolean => {
  const maybeStatus = (tx as { status?: unknown }).status;
  if (typeof maybeStatus !== "string") {
    return true;
  }

  const normalized = maybeStatus.trim().toLowerCase();
  if (!normalized) return true;

  return normalized === "accepted" || normalized === "confirmed" || normalized === "finalized";
};

const findTransition = (
  tx: ExplorerTx,
  program: string,
  functionName: string,
): ExplorerTransition | undefined => {
  if (!isExecuteTx(tx)) {
    throw new Error(`Expected execute tx, got ${String((tx as { type?: unknown }).type)}`);
  }

  return tx.execution.transitions.find((t: ExplorerTransition) => t.program === program && t.function === functionName);
};

const publicInputsFromTransition = (transition: ExplorerTransition): string[] => {
  return (transition.inputs ?? [])
    .filter((io: ExplorerTransitionIO) => io.type === "public")
    .map((io: ExplorerTransitionIO) => io.value ?? "");
};

const verifyExecuteTransition = async ({
  txId,
  programId,
  functionName,
  expectedFieldId,
  expectedFieldLabel,
  expectedPriceMicrocredits,
  expectedPriceLabel,
  walletAddressHint,
}: {
  txId: string;
  programId: string;
  functionName: string;
  expectedFieldId: string;
  expectedFieldLabel: string;
  expectedPriceMicrocredits?: bigint;
  expectedPriceLabel?: string;
  walletAddressHint?: string;
}): Promise<{ walletHash: string }> => {
  const tx = await fetchExplorerTx(txId);
  const transition = findTransition(tx, programId, functionName);
  if (!transition) {
    throw new Error(`${functionName} transition not found in transaction`);
  }

  if (!txAppearsAccepted(tx)) {
    throw new Error(`Transaction ${txId} is not accepted yet`);
  }

  const expectedField = toFieldLiteral(expectedFieldId);
  const publicInputs = publicInputsFromTransition(transition);
  if (!includesLiteral(publicInputs, expectedField)) {
    throw new Error(`${functionName} public ${expectedFieldLabel} mismatch`);
  }

  if (typeof expectedPriceMicrocredits === "bigint") {
    const priceInputs = publicInputs.filter((value) => normalizeLiteral(value) !== normalizeLiteral(expectedField));
    if (hasUnsignedIntegerLiteral(priceInputs)) {
      const expectedPrice = toU64Literal(expectedPriceMicrocredits);
      if (!includesLiteral(priceInputs, expectedPrice)) {
        throw new Error(`${functionName} public ${expectedPriceLabel ?? "amount"} mismatch`);
      }
    }
  }

  const address = extractFeePayerAddress(tx) ?? walletAddressHint;
  return {
    walletHash: walletHash(resolveWalletAddress(address)),
  };
};

const verifyMockOnly = (
  resourceFieldId: string,
  walletAddressHint?: string,
): VerifiedOwnership => {
  const address = resolveWalletAddress(walletAddressHint);
  return {
    walletHash: walletHash(address),
    resourceFieldId,
  };
};

export const verifySubscriptionProof = async (
  input: SubscriptionProofInput,
): Promise<VerifiedOwnership> => {
  if (env.proofVerificationMode === "mock") {
    return verifyMockOnly(input.creatorFieldId, input.walletAddressHint);
  }

  if (!input.proveTxId) {
    throw new Error("Missing proveTxId. Expected an on-chain execute tx calling prove_subscription.");
  }

  const verified = await verifyExecuteTransition({
    txId: input.proveTxId,
    programId: env.subscriptionProgramId,
    functionName: "prove_subscription",
    expectedFieldId: input.creatorFieldId,
    expectedFieldLabel: "creatorId",
    walletAddressHint: input.walletAddressHint,
  });

  return {
    walletHash: verified.walletHash,
    resourceFieldId: input.creatorFieldId,
    provedByTxId: input.proveTxId,
  };
};

export const verifyContentAccessProof = async (
  input: ContentAccessProofInput,
): Promise<VerifiedOwnership> => {
  if (env.proofVerificationMode === "mock") {
    return verifyMockOnly(input.contentFieldId, input.walletAddressHint);
  }

  if (!input.proveTxId) {
    throw new Error("Missing proveTxId. Expected an on-chain execute tx calling prove_content_access.");
  }

  const verified = await verifyExecuteTransition({
    txId: input.proveTxId,
    programId: env.ppvProgramId,
    functionName: "prove_content_access",
    expectedFieldId: input.contentFieldId,
    expectedFieldLabel: "contentId",
    walletAddressHint: input.walletAddressHint,
  });

  return {
    walletHash: verified.walletHash,
    resourceFieldId: input.contentFieldId,
    provedByTxId: input.proveTxId,
  };
};

export const verifySubscriptionPayment = async (
  input: SubscriptionPaymentInput,
): Promise<VerifiedOwnership> => {
  if (env.proofVerificationMode === "mock") {
    return verifyMockOnly(input.creatorFieldId, input.walletAddressHint);
  }

  if (!input.purchaseTxId) {
    throw new Error("Missing purchaseTxId. Expected an on-chain execute tx calling subscribe.");
  }

  const verified = await verifyExecuteTransition({
    txId: input.purchaseTxId,
    programId: env.subscriptionProgramId,
    functionName: "pay_and_subscribe",
    expectedFieldId: input.creatorFieldId,
    expectedFieldLabel: "creatorId",
    expectedPriceMicrocredits: input.expectedPriceMicrocredits,
    expectedPriceLabel: "subscriptionPriceMicrocredits",
    walletAddressHint: input.walletAddressHint,
  });

  return {
    walletHash: verified.walletHash,
    resourceFieldId: input.creatorFieldId,
    provedByTxId: input.purchaseTxId,
  };
};

export const verifyPpvPayment = async (
  input: PpvPaymentInput,
): Promise<VerifiedOwnership> => {
  if (env.proofVerificationMode === "mock") {
    return verifyMockOnly(input.contentFieldId, input.walletAddressHint);
  }

  if (!input.purchaseTxId) {
    throw new Error("Missing purchaseTxId. Expected an on-chain execute tx calling buy_content.");
  }

  const verified = await verifyExecuteTransition({
    txId: input.purchaseTxId,
    programId: env.ppvProgramId,
    functionName: "buy_content",
    expectedFieldId: input.contentFieldId,
    expectedFieldLabel: "contentId",
    expectedPriceMicrocredits: input.expectedPriceMicrocredits,
    expectedPriceLabel: "ppvPriceMicrocredits",
    walletAddressHint: input.walletAddressHint,
  });

  return {
    walletHash: verified.walletHash,
    resourceFieldId: input.contentFieldId,
    provedByTxId: input.purchaseTxId,
  };
};
