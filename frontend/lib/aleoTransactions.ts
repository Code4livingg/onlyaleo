import { Network, type TransactionOptions } from "@provablehq/aleo-types";
import type { WalletContextState } from "@provablehq/aleo-wallet-adaptor-react";


interface TransactionResult {
  transactionId?: string;
}

interface RequestTransactionLike {
  requestTransaction?: (options: TransactionOptions) => Promise<TransactionResult | undefined>;
}

interface RequestExecutionLike {
  requestExecution?: (requestData: {
    address: string;
    chainId: string;
    fee: number;
    feePrivate: boolean;
    transitions: Array<{
      program: string;
      functionName: string;
      inputs: string[];
    }>;
  }) => Promise<TransactionResult | undefined>;
}

interface TransactionHistoryLike {
  requestTransactionHistory?: (program: string) => Promise<unknown>;
}

interface TransactionStatusLike {
  transactionStatus?: (transactionId: string) => Promise<unknown>;
}

interface WalletExecutionResult {
  accepted: boolean;
  chainTxId?: string;
  lastStatus?: string;
}

interface WalletHistoryRecord {
  id?: string;
  transactionId?: string;
  requestId?: string;
  ids: string[];
}

const pickAnyOnChainTxId = (txs: WalletHistoryRecord[]): string | undefined => {
  for (const tx of txs) {
    for (const id of tx.ids) {
      if (isOnChainAleoTxId(id)) {
        return id;
      }
    }
    if (tx.transactionId && isOnChainAleoTxId(tx.transactionId)) {
      return tx.transactionId;
    }
    if (tx.id && isOnChainAleoTxId(tx.id)) {
      return tx.id;
    }
  }

  return undefined;
};

const getTransactionId = (result: unknown): string | undefined => {
  if (!result || typeof result !== "object") return undefined;

  const keys = [
    "transactionId",
    "transaction_id",
    "txId",
    "txid",
    "id",
    "eventId",
    "event_id",
    "hash",
    "txHash",
    "transactionHash",
  ];
  const root = result as Record<string, unknown>;

  for (const key of keys) {
    const value = root[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  for (const nestedKey of ["transaction", "result", "data", "payload"]) {
    const nested = root[nestedKey];
    if (!nested || typeof nested !== "object") continue;
    for (const key of keys) {
      const value = (nested as Record<string, unknown>)[key];
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    }
  }

  return undefined;
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function isOnChainAleoTxId(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^at1[0-9a-z]{20,}$/i.test(value.trim());
}

const isTemporaryWalletTxId = (value: string | null | undefined): boolean =>
  !!value && !isOnChainAleoTxId(value);

function isUserRejectedError(error: unknown): boolean {
  const message = (error as Error)?.message ?? "";
  return /reject|denied|cancel|declined|not granted|user/i.test(message);
}

const isNoSelectedAccountError = (error: unknown): boolean => {
  const message = (error as Error)?.message ?? "";
  return /no selected account/i.test(message);
};

const noSelectedAccountMessage = (): string =>
  "No selected account in wallet. Open your wallet extension, select an account, reconnect, then retry.";

export const toFieldLiteral = (value: string): string => (value.endsWith("field") ? value : `${value}field`);

export const toU64Literal = (microcredits: string | number | bigint | null | undefined): string => {
  if (microcredits === null || microcredits === undefined || microcredits === "") {
    return "0u64";
  }

  let numericValue: bigint;
  if (typeof microcredits === "bigint") {
    numericValue = microcredits;
  } else if (typeof microcredits === "number") {
    if (!Number.isFinite(microcredits) || !Number.isInteger(microcredits) || !Number.isSafeInteger(microcredits)) {
      throw new Error("Microcredits number must be a safe integer.");
    }
    numericValue = BigInt(microcredits);
  } else {
    numericValue = BigInt(microcredits);
  }

  if (numericValue < 0n) {
    throw new Error("Microcredits must be non-negative.");
  }

  return `${numericValue}u64`;
};

const getWalletAdapterName = (wallet: WalletContextState): string =>
  String(wallet.wallet?.adapter?.name ?? "").trim().toLowerCase();

const withWalletDefaults = (wallet: WalletContextState, tx: TransactionOptions): TransactionOptions => {
  // Keep wallet defaults unless explicitly overridden by caller.
  // For some wallet/account states, forcing private/public fee can make execution fail.
  void wallet;
  return tx;
};

const isLegacyInjectedWallet = (wallet: WalletContextState): boolean => {
  const name = getWalletAdapterName(wallet);
  return name.includes("leo") || name.includes("fox") || name.includes("shield");
};

const allowRawExecutionFallback = (wallet: WalletContextState): boolean => {
  const name = getWalletAdapterName(wallet);
  return name.includes("leo") || name.includes("fox") || name.includes("shield");
};

const toLeoChainId = (network: WalletContextState["network"]): string =>
  network === Network.MAINNET ? "mainnet" : "testnetbeta";

const getRawExecutionWallets = (wallet: WalletContextState): RequestExecutionLike[] => {
  const out: RequestExecutionLike[] = [];
  const seen = new Set<object>();

  const add = (candidate: unknown): void => {
    if (!candidate || typeof candidate !== "object") return;
    const casted = candidate as RequestExecutionLike;
    if (typeof casted.requestExecution !== "function") return;
    const ref = candidate as object;
    if (seen.has(ref)) return;
    seen.add(ref);
    out.push(casted);
  };

  const adapter = wallet.wallet?.adapter as Record<string, unknown> | undefined;
  add(adapter?.["_leoWallet"]);
  add(adapter?.["_foxWallet"]);
  add(adapter?.["_shieldWallet"]);

  if (typeof window !== "undefined") {
    const win = window as unknown as {
      leoWallet?: unknown;
      leo?: unknown;
      foxwallet?: { aleo?: unknown };
      shieldwallet?: { aleo?: unknown };
      shieldWallet?: unknown;
      shield?: unknown;
    };
    add(win.leoWallet);
    add(win.leo);
    add(win.foxwallet?.aleo);
    add(win.shieldwallet?.aleo);
    add(win.shieldWallet);
    add(win.shield);
  }

  return out;
};

const requestExecutionViaRawWallet = async (
  wallet: WalletContextState,
  tx: TransactionOptions,
): Promise<string | undefined> => {
  if (!isLegacyInjectedWallet(wallet)) {
    return undefined;
  }

  const address = wallet.address;
  if (!address) {
    return undefined;
  }

  const requestData = {
    address,
    chainId: toLeoChainId(wallet.network),
    fee: tx.fee ?? 0.001,
    feePrivate: tx.privateFee ?? false,
    transitions: [
      {
        program: tx.program,
        functionName: tx.function,
        inputs: tx.inputs,
      },
    ],
  };

  for (const raw of getRawExecutionWallets(wallet)) {
    const result = await raw.requestExecution?.(requestData);
    const txId = getTransactionId(result);
    if (txId) {
      return txId;
    }
  }

  return undefined;
};

export const requestTransactionCompat = async (
  wallet: WalletContextState,
  tx: TransactionOptions,
): Promise<string> => {
  const txWithDefaults = withWalletDefaults(wallet, tx);

  const contextRequest = (wallet as WalletContextState & RequestTransactionLike).requestTransaction;
  const adapterRequest = (wallet.wallet?.adapter as RequestTransactionLike | undefined)?.requestTransaction;

  try {
    if (typeof contextRequest === "function") {
      const result = await contextRequest(txWithDefaults);
      const transactionId = getTransactionId(result);
      if (!transactionId) throw new Error("Wallet did not return a transaction ID.");
      return transactionId;
    }

    if (typeof adapterRequest === "function") {
      const result = await adapterRequest(txWithDefaults);
      const transactionId = getTransactionId(result);
      if (!transactionId) throw new Error("Wallet did not return a transaction ID.");
      return transactionId;
    }

    const result = await wallet.executeTransaction(txWithDefaults);
    const transactionId = getTransactionId(result);
    if (!transactionId) throw new Error("Wallet did not return a transaction ID.");
    return transactionId;
  } catch (error) {
    if (isNoSelectedAccountError(error)) {
      await wallet.disconnect().catch(() => undefined);
      throw new Error(noSelectedAccountMessage());
    }
    if (isUserRejectedError(error)) {
      throw error;
    }

    if (isLegacyInjectedWallet(wallet) && allowRawExecutionFallback(wallet)) {
      try {
        const rawTxId = await requestExecutionViaRawWallet(wallet, txWithDefaults);
        if (rawTxId) {
          return rawTxId;
        }
      } catch (rawError) {
        if (isNoSelectedAccountError(rawError)) {
          await wallet.disconnect().catch(() => undefined);
          throw new Error(noSelectedAccountMessage());
        }
        if (isUserRejectedError(rawError)) {
          throw rawError;
        }

        const primary = (error as Error)?.message ?? "Wallet executeTransaction failed.";
        const secondary = (rawError as Error)?.message ?? "Raw requestExecution failed.";
        throw new Error(`${primary} | ${secondary}`);
      }
    }
    throw error;
  }
};

interface ExecutePaymentTxInput {
  wallet: WalletContextState;
  programId: string;
  functionName: string;
  fieldId: string;
  priceMicrocredits: string | number | bigint | null | undefined;
  /** Creator/recipient wallet address — passed as public input so the contract can transfer credits */
  creatorAddress: string;
}

const arityPreference = new Map<string, 1 | 2>();

const isAcceptedWalletStatus = (status: string): boolean =>
  /accepted|confirmed|finalized|success|mined/i.test(status);

const isFailedWalletStatus = (status: string): boolean =>
  /failed|reject|error|aborted|cancel|denied|invalid/i.test(status);

const getStringByKey = (value: unknown, keys: string[]): string | undefined => {
  if (!value || typeof value !== "object") return undefined;

  const obj = value as Record<string, unknown>;
  for (const key of keys) {
    const maybe = obj[key];
    if (typeof maybe === "string" && maybe.trim().length > 0) {
      return maybe.trim();
    }
  }

  return undefined;
};

const collectStringsByKeysDeep = (
  value: unknown,
  keys: string[],
  depth = 0,
): string[] => {
  if (depth > 4 || !value || typeof value !== "object") {
    return [];
  }

  const out: string[] = [];
  const obj = value as Record<string, unknown>;

  for (const key of keys) {
    const direct = obj[key];
    if (typeof direct === "string" && direct.trim().length > 0) {
      out.push(direct.trim());
    }
  }

  for (const nestedValue of Object.values(obj)) {
    if (nestedValue && typeof nestedValue === "object") {
      out.push(...collectStringsByKeysDeep(nestedValue, keys, depth + 1));
    }
  }

  return out;
};

const getRawWalletApis = (wallet: WalletContextState): Array<TransactionHistoryLike & TransactionStatusLike> => {
  const apis: Array<TransactionHistoryLike & TransactionStatusLike> = [];
  const seen = new Set<object>();

  const addCandidate = (candidate: unknown): void => {
    if (!candidate || typeof candidate !== "object") return;
    const casted = candidate as TransactionHistoryLike & TransactionStatusLike;

    const hasHistory = typeof casted.requestTransactionHistory === "function";
    const hasStatus = typeof casted.transactionStatus === "function";
    if (!hasHistory && !hasStatus) return;

    const objectRef = candidate as object;
    if (seen.has(objectRef)) return;
    seen.add(objectRef);
    apis.push(casted);
  };

  const adapter = wallet.wallet?.adapter as Record<string, unknown> | undefined;
  addCandidate(adapter?.["_leoWallet"]);
  addCandidate(adapter?.["_foxWallet"]);
  addCandidate(adapter?.["_shieldWallet"]);
  addCandidate(adapter?.["_puzzleWallet"]);

  if (typeof window !== "undefined") {
    const win = window as unknown as {
      leoWallet?: unknown;
      leo?: unknown;
      foxwallet?: { aleo?: unknown };
      shieldwallet?: { aleo?: unknown };
      shieldWallet?: unknown;
      shield?: unknown;
      puzzle?: unknown;
    };
    addCandidate(win.leoWallet);
    addCandidate(win.leo);
    addCandidate(win.foxwallet?.aleo);
    addCandidate(win.shieldwallet?.aleo);
    addCandidate(win.shieldWallet);
    addCandidate(win.shield);
    addCandidate(win.puzzle);
  }

  return apis;
};

const normalizeStatus = (value: unknown): string => {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return "";
  if (text === "finalized") return "accepted";
  if (text === "completed") return "pending";
  return text;
};

const extractErrorMessage = (value: unknown): string | undefined => {
  const topLevel = getStringByKey(value, ["error", "message", "reason", "details"]);
  if (topLevel) return topLevel;

  const deep = collectStringsByKeysDeep(value, ["error", "message", "reason", "details"]);
  return deep[0];
};

const extractTxIdCandidate = (value: unknown): string | undefined => {
  const keys = [
    "transactionId",
    "transaction_id",
    "txId",
    "txid",
    "id",
    "hash",
    "txHash",
    "transactionHash",
    "aleoTransactionId",
    "eventId",
    "event_id",
  ];
  const top = keys
    .map((key) => getStringByKey(value, [key]))
    .filter((candidate): candidate is string => Boolean(candidate));
  const deep = collectStringsByKeysDeep(value, keys);
  const merged = uniqueStrings([...top, ...deep]);
  const onChain = merged.find((candidate) => isOnChainAleoTxId(candidate));
  return onChain ?? merged[0];
};

const extractStatusCandidate = (value: unknown): string | undefined => {
  const topLevel = getStringByKey(value, [
    "status",
    "state",
    "txStatus",
    "transactionStatus",
  ]);
  if (topLevel) return topLevel;

  const deep = collectStringsByKeysDeep(value, [
    "status",
    "state",
    "txStatus",
    "transactionStatus",
  ]);
  return deep[0];
};

const readRawWalletStatus = async (
  wallet: WalletContextState,
  requestTxId: string,
): Promise<{ status?: string; transactionId?: string; error?: string }> => {
  const rawApis = getRawWalletApis(wallet);
  for (const api of rawApis) {
    if (typeof api.transactionStatus !== "function") continue;
    try {
      const response = await api.transactionStatus(requestTxId);
      const status = normalizeStatus(extractStatusCandidate(response));
      const transactionId = extractTxIdCandidate(response);
      const error = extractErrorMessage(response);
      if (status || transactionId || error) {
        return { status, transactionId, error };
      }
    } catch {
      // Ignore and continue.
    }
  }

  return {};
};

export const waitForWalletExecution = async (
  wallet: WalletContextState,
  transactionId: string,
  options?: { attempts?: number; delayMs?: number },
): Promise<WalletExecutionResult> => {
  const attempts = options?.attempts ?? 45;
  const delayMs = options?.delayMs ?? 2000;
  let chainTxId: string | undefined;
  let lastStatus: string | undefined;
  let noStatusCounter = 0;
  let statusLookupErrorCounter = 0;

  for (let i = 0; i < attempts; i += 1) {
    try {
      const responseRaw = await wallet.transactionStatus(transactionId);
      // The adapter returns a structured object: { status, transactionId, error }
      const response = (responseRaw as unknown) as Record<string, unknown> | undefined;
      let status = normalizeStatus(response?.status ?? extractStatusCandidate(responseRaw));
      let errorMessage = (response?.error as string | undefined) ?? extractErrorMessage(responseRaw);
      const txIdFromStatus =
        (response?.transactionId as string | undefined) ??
        extractTxIdCandidate(responseRaw);
      if (txIdFromStatus) {
        chainTxId = txIdFromStatus;
      }

      // Leo/Fox adapters currently strip transactionId/error from response.
      if (!status || !txIdFromStatus) {
        const rawStatus = await readRawWalletStatus(wallet, transactionId);
        if (!status && rawStatus.status) {
          status = rawStatus.status;
        }
        if (!chainTxId && rawStatus.transactionId) {
          chainTxId = rawStatus.transactionId;
        }
        if (!errorMessage && rawStatus.error) {
          errorMessage = rawStatus.error;
        }
      }

      if (!status) {
        noStatusCounter += 1;
        if (isTemporaryWalletTxId(transactionId) && noStatusCounter >= 12) {
          return {
            accepted: false,
            chainTxId,
            lastStatus,
          };
        }
        await wait(delayMs);
        continue;
      }
      noStatusCounter = 0;
      lastStatus = status;

      if (isAcceptedWalletStatus(status)) {
        return {
          accepted: true,
          chainTxId,
          lastStatus: status,
        };
      }

      if (isFailedWalletStatus(status)) {
        const pendingRequestId =
          isTemporaryWalletTxId(transactionId) &&
          (!chainTxId || isTemporaryWalletTxId(chainTxId));

        // Some adapters transiently return "failed" for request IDs before the explorer tx is available.
        if (pendingRequestId) {
          await wait(delayMs);
          continue;
        }

        throw new Error(`Wallet transaction failed: ${errorMessage ?? `status "${status}"`}.`);
      }
    } catch (error) {
      const message = (error as Error)?.message ?? "";
      if (isUserRejectedError(error) || /wallet transaction failed|wallet reported transaction status/i.test(message)) {
        throw error;
      }

      // Some adapters throw while still exposing data on raw wallet APIs.
      const rawStatus = await readRawWalletStatus(wallet, transactionId);
      if (rawStatus.transactionId) {
        chainTxId = rawStatus.transactionId;
      }
      if (rawStatus.status) {
        const status = normalizeStatus(rawStatus.status);
        lastStatus = status;
        noStatusCounter = 0;
        statusLookupErrorCounter = 0;

        if (isAcceptedWalletStatus(status)) {
          return {
            accepted: true,
            chainTxId,
            lastStatus: status,
          };
        }

        if (isFailedWalletStatus(status)) {
          const pendingRequestId =
            isTemporaryWalletTxId(transactionId) &&
            (!chainTxId || isTemporaryWalletTxId(chainTxId));
          if (!pendingRequestId) {
            throw new Error(`Wallet transaction failed: ${rawStatus.error ?? `status "${status}"`}.`);
          }
        }
      } else {
        statusLookupErrorCounter += 1;
        if (isTemporaryWalletTxId(transactionId) && statusLookupErrorCounter >= 12) {
          return {
            accepted: false,
            chainTxId,
            lastStatus,
          };
        }
      }
      // Ignore transient status lookup errors and let backend verification retry handle finality.
    }

    await wait(delayMs);
  }

  return {
    accepted: false,
    chainTxId,
    lastStatus,
  };
};

const pickResolvedTxId = (
  requestId: string,
  txs: WalletHistoryRecord[],
): string | undefined => {
  for (const tx of txs) {
    if (!tx.ids.includes(requestId)) continue;
    const ids = tx.ids.filter((id) => id !== requestId);

    for (const id of ids) {
      if (isOnChainAleoTxId(id)) {
        return id;
      }
    }

    for (const id of ids) {
      if (!isUuidLike(id)) {
        return id;
      }
    }

    if (
      tx.transactionId &&
      tx.transactionId !== requestId &&
      isOnChainAleoTxId(tx.transactionId)
    ) {
      return tx.transactionId;
    }
    if (tx.id && tx.id !== requestId && isOnChainAleoTxId(tx.id)) {
      return tx.id;
    }
  }

  return undefined;
};

const uniqueStrings = (values: string[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const normalized = value.trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
};

const extractHistoryArrays = (value: unknown, depth = 0): unknown[] => {
  if (depth > 3 || !value || typeof value !== "object") {
    return [];
  }

  if (Array.isArray(value)) {
    return value;
  }

  const obj = value as Record<string, unknown>;
  const direct = obj["transactions"];
  if (Array.isArray(direct)) {
    return direct;
  }

  const events = obj["events"];
  if (Array.isArray(events)) {
    return events;
  }

  const txs = obj["txs"];
  if (Array.isArray(txs)) {
    return txs;
  }

  const history = obj["history"];
  if (Array.isArray(history)) {
    return history;
  }

  const items = obj["items"];
  if (Array.isArray(items)) {
    return items;
  }

  const data = obj["data"];
  if (data) {
    const nested = extractHistoryArrays(data, depth + 1);
    if (nested.length > 0) {
      return nested;
    }
  }

  return [];
};

const extractIdsFromRecord = (value: unknown, depth = 0): string[] => {
  if (depth > 3 || !value || typeof value !== "object") {
    return [];
  }

  const obj = value as Record<string, unknown>;
  const keys = [
    "id",
    "transactionId",
    "txId",
    "requestId",
    "eventId",
    "tempTransactionId",
    "temp_tx_id",
    "requestTxId",
    "request_tx_id",
    "transaction_id",
    "request_id",
    "txid",
    "txHash",
    "transactionHash",
    "hash",
  ];
  const direct = keys
    .map((key) => obj[key])
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);

  const nestedKeys = ["transaction", "event", "result", "metadata", "payload"];
  const nested = nestedKeys.flatMap((key) => extractIdsFromRecord(obj[key], depth + 1));
  return uniqueStrings([...direct, ...nested]);
};

const toHistoryRecord = (value: unknown): WalletHistoryRecord => {
  const id = getStringByKey(value, ["id"]);
  const transactionId = getStringByKey(value, ["transactionId", "txId", "transaction_id"]);
  const requestId = getStringByKey(value, [
    "requestId",
    "request_id",
    "eventId",
    "tempTransactionId",
    "temp_tx_id",
    "requestTxId",
    "request_tx_id",
  ]);
  const ids = uniqueStrings([
    ...extractIdsFromRecord(value),
    ...(id ? [id] : []),
    ...(transactionId ? [transactionId] : []),
    ...(requestId ? [requestId] : []),
  ]);

  return {
    id,
    transactionId,
    requestId,
    ids,
  };
};

const getHistoryRecordsFromResponse = (value: unknown): WalletHistoryRecord[] => {
  const txs = extractHistoryArrays(value);
  if (!Array.isArray(txs) || txs.length === 0) {
    return [];
  }

  return txs.map((tx) => toHistoryRecord(tx));
};

const readHistoryResponses = async (wallet: WalletContextState, programId: string): Promise<unknown[]> => {
  const responses: unknown[] = [];

  const contextHistoryApi = wallet as WalletContextState & TransactionHistoryLike;
  if (typeof contextHistoryApi.requestTransactionHistory === "function") {
    try {
      responses.push(await contextHistoryApi.requestTransactionHistory(programId));
    } catch {
      // Ignore context API failures.
    }
  }

  for (const api of getRawWalletApis(wallet)) {
    if (typeof api.requestTransactionHistory !== "function") continue;
    try {
      responses.push(await api.requestTransactionHistory(programId));
    } catch {
      // Ignore wallet-specific API failures.
    }
  }

  return responses;
};

export const resolveExplorerTxId = async (
  wallet: WalletContextState,
  programId: string,
  requestTxId: string,
  options?: { attempts?: number; delayMs?: number; statusTxId?: string },
): Promise<string> => {
  const statusTxId = options?.statusTxId;
  if (statusTxId && isOnChainAleoTxId(statusTxId)) {
    return statusTxId;
  }

  if (isOnChainAleoTxId(requestTxId)) {
    return requestTxId;
  }

  const attempts = options?.attempts ?? 45;
  const delayMs = options?.delayMs ?? 2000;
  let noHistoryCounter = 0;

  for (let i = 0; i < attempts; i += 1) {
    const historyResponses = await readHistoryResponses(wallet, programId);
    let foundRecords = false;
    for (const history of historyResponses) {
      const records = getHistoryRecordsFromResponse(history);
      if (records.length === 0) continue;
      foundRecords = true;

      const resolved = pickResolvedTxId(requestTxId, records);
      if (resolved && isOnChainAleoTxId(resolved)) {
        return resolved;
      }

      // Some wallets do not include the temporary request id in history entries.
      // For program-scoped history, the newest on-chain entry is still a useful fallback.
      if (isTemporaryWalletTxId(requestTxId)) {
        const fallback = pickAnyOnChainTxId(records);
        if (fallback && isOnChainAleoTxId(fallback)) {
          return fallback;
        }
      }
    }

    if (!foundRecords) {
      noHistoryCounter += 1;
      if (isTemporaryWalletTxId(requestTxId) && noHistoryCounter >= 12) {
        return options?.statusTxId ?? requestTxId;
      }
    } else {
      noHistoryCounter = 0;
    }

    await wait(delayMs);
  }

  return options?.statusTxId ?? requestTxId;
};

const ALEO_EXPLORER_API = "https://api.explorer.provable.com/v1";

/**
 * Polls the Aleo testnet explorer API directly to find the real on-chain
 * at1... transaction ID. Used as a fallback when the wallet's own history
 * API cannot resolve a temporary ID (e.g. shield_*, puzzle-uuid, etc.).
 *
 * Strategy: query the latest transactions for the given program and return
 * the most recent one. Since the user just submitted, it should be first.
 */
export const pollExplorerForTxId = async (
  programId: string,
  options?: { attempts?: number; delayMs?: number },
): Promise<string | undefined> => {
  const attempts = options?.attempts ?? 60;
  const delayMs = options?.delayMs ?? 3000;

  for (let i = 0; i < attempts; i += 1) {
    try {
      const url = `${ALEO_EXPLORER_API}/testnet/program/${programId}/transactions?limit=5`;
      const response = await fetch(url);
      if (!response.ok) {
        await wait(delayMs);
        continue;
      }

      const data: unknown = await response.json();
      if (!data || !Array.isArray(data)) {
        await wait(delayMs);
        continue;
      }

      // Each entry has a transaction.id field that is the real on-chain at1... ID
      for (const entry of data as unknown[]) {
        const rec = entry as Record<string, unknown>;

        // Try top-level id
        const topId = getStringByKey(rec, ["id", "transactionId", "transaction_id", "txId", "txid"]);
        if (topId && isOnChainAleoTxId(topId)) return topId;

        // Try nested transaction object
        const txObj = rec["transaction"];
        if (txObj && typeof txObj === "object") {
          const nestedId = getStringByKey(txObj as Record<string, unknown>, ["id", "transactionId", "transaction_id"]);
          if (nestedId && isOnChainAleoTxId(nestedId)) return nestedId;
        }

        // Deep scan all string fields
        const deep = collectStringsByKeysDeep(rec, ["id", "transactionId", "transaction_id", "txId", "txid"]);
        const onChain = deep.find((v) => isOnChainAleoTxId(v));
        if (onChain) return onChain;
      }
    } catch {
      // Network error — keep retrying
    }

    await wait(delayMs);
  }

  return undefined;
};

export const executePaymentTransaction = async ({
  wallet,
  programId,
  functionName,
  fieldId,
  priceMicrocredits,
  creatorAddress,
}: ExecutePaymentTxInput): Promise<string> => {
  const fieldInput = toFieldLiteral(fieldId);
  const priceInput = toU64Literal(priceMicrocredits);
  const adapterName = getWalletAdapterName(wallet);

  // New contracts: buy_content(content_id, creator_address, price) / subscribe(creator_id, creator_address, price)
  try {
    const txId = await requestTransactionCompat(wallet, {
      program: programId,
      function: functionName,
      inputs: [fieldInput, creatorAddress, priceInput],
      fee: 250000,       // 0.25 ALEO network execution fee
      privateFee: false,
    });
    return txId;
  } catch (error) {
    if (isUserRejectedError(error)) {
      throw error;
    }
    throw new Error(
      `${(error as Error).message ?? "Payment transaction failed."}. wallet=${adapterName || "unknown"} program=${programId} function=${functionName}`,
    );
  }
};

