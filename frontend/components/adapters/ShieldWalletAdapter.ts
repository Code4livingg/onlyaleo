import {
  Account,
  Network,
  TransactionOptions,
  TransactionStatusResponse,
  TxHistoryResult,
} from "@provablehq/aleo-types";
import {
  AleoDeployment,
  WalletDecryptPermission,
  WalletName,
  WalletReadyState,
} from "@provablehq/aleo-wallet-standard";
import {
  BaseAleoWalletAdapter,
  MethodNotImplementedError,
  scopePollingDetectionStrategy,
  WalletConnectionError,
  WalletDecryptionError,
  WalletDecryptionNotAllowedError,
  WalletDisconnectionError,
  WalletError,
  WalletNotConnectedError,
  WalletSignMessageError,
  WalletTransactionError,
} from "@provablehq/aleo-wallet-adaptor-core";
import {
  AleoTransaction,
  LEO_NETWORK_MAP,
  LeoWalletAdapterConfig,
} from "@provablehq/aleo-wallet-adaptor-leo";

interface ShieldTransactionResult {
  transactionId?: string;
  [key: string]: unknown;
}

interface ShieldStatusResult {
  status?: string;
  transactionId?: string;
  error?: string;
  message?: string;
  reason?: string;
  details?: string;
  [key: string]: unknown;
}

interface ShieldRecordsResult {
  records?: unknown[];
}

interface ShieldSignatureResult {
  signature: Uint8Array;
}

interface ShieldDecryptResult {
  text: string;
}

interface ShieldWalletLike {
  publicKey?: string;
  connect: (...args: unknown[]) => Promise<void> | void;
  disconnect: () => Promise<void> | void;
  signMessage?: (message: Uint8Array) => Promise<ShieldSignatureResult>;
  decrypt?: (
    cipherText: string,
    tpk?: string,
    programId?: string,
    functionName?: string,
    index?: number,
  ) => Promise<ShieldDecryptResult>;
  requestTransaction?: (
    transaction: AleoTransaction,
  ) => Promise<ShieldTransactionResult>;
  requestExecution?: (
    transaction: AleoTransaction,
  ) => Promise<ShieldTransactionResult>;
  executeTransaction?: (
    transaction: TransactionOptions & { network?: Network },
  ) => Promise<ShieldTransactionResult | string | unknown>;
  transactionStatus?: (transactionId: string) => Promise<ShieldStatusResult>;
  requestTransactionHistory?: (program: string) => Promise<{
    transactions?: Array<{
      transactionId?: string;
      txId?: string;
      id?: string;
      requestId?: string;
      eventId?: string;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  }>;
  transitionViewKeys?: (transactionId: string) => Promise<string[]>;
  requestRecords?: (program: string) => Promise<ShieldRecordsResult>;
  requestRecordPlaintexts?: (program: string) => Promise<ShieldRecordsResult>;
  requestDeploy?: (deployment: {
    address: string;
    chainId: string;
    program: string;
    fee: number;
    feePrivate: boolean;
  }) => Promise<ShieldTransactionResult>;
}

interface ShieldWindow extends Window {
  shieldwallet?: { aleo?: ShieldWalletLike } | ShieldWalletLike;
  shieldWallet?: ShieldWalletLike;
  shield?: ShieldWalletLike;
}

const isShieldLikeWallet = (value: unknown): value is ShieldWalletLike => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.connect === "function" &&
    typeof candidate.disconnect === "function"
  );
};

const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }

  if (typeof error === "string" && error.trim()) {
    return error.trim();
  }

  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    for (const key of ["message", "error", "reason", "details"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }
  }

  return "";
};

const getStringByKey = (value: unknown, keys: string[]): string | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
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
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      out.push(candidate.trim());
    }
  }

  for (const nestedValue of Object.values(record)) {
    if (nestedValue && typeof nestedValue === "object") {
      out.push(...collectStringsByKeysDeep(nestedValue, keys, depth + 1));
    }
  }

  return out;
};

const pickFirstString = (value: unknown, keys: string[]): string | undefined => {
  const direct = getStringByKey(value, keys);
  if (direct) return direct;
  const deep = collectStringsByKeysDeep(value, keys);
  return deep[0];
};

const extractShieldStatusResponse = (
  value: unknown,
): TransactionStatusResponse | undefined => {
  const status = pickFirstString(value, [
    "status",
    "state",
    "txStatus",
    "transactionStatus",
  ]);
  const txCandidates = collectStringsByKeysDeep(value, [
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
  ]);
  const transactionId =
    txCandidates.find((candidate) => /^at1[0-9a-z]{20,}$/i.test(candidate)) ??
    txCandidates[0];
  const error = pickFirstString(value, ["error", "message", "reason", "details"]);

  if (!status && !transactionId && !error) {
    return undefined;
  }

  return {
    status: status ?? "pending",
    transactionId,
    error,
  };
};

const isUserRejectedError = (error: unknown): boolean =>
  /reject|denied|cancel|declined|not granted|user/i.test(
    extractErrorMessage(error),
  );

const isExpiredDappSessionError = (error: unknown): boolean => {
  const message = extractErrorMessage(error).toLowerCase();
  return (
    message.includes("dapp not connected") ||
    message.includes("connection expired") ||
    message.includes("session expired")
  );
};

const isLikelySignatureError = (error: unknown): boolean => {
  const message = extractErrorMessage(error).toLowerCase();
  if (!message) {
    return true;
  }

  return /invalid|param|argument|expected|arity|unsupported|not support/i.test(
    message,
  );
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const looksLikeAleoAddress = (value: string): boolean =>
  /^aleo1[0-9a-z]{20,}$/i.test(value.trim());

const extractAddressFromConnectResult = (
  value: unknown,
  depth = 0,
  seen?: Set<object>,
): string | undefined => {
  if (depth > 4 || value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === "string") {
    const normalized = value.trim();
    if (looksLikeAleoAddress(normalized)) return normalized;
    return undefined;
  }

  if (typeof value !== "object") {
    return undefined;
  }

  const objectValue = value as Record<string, unknown>;
  const localSeen = seen ?? new Set<object>();
  if (localSeen.has(objectValue)) {
    return undefined;
  }
  localSeen.add(objectValue);

  for (const key of ["address", "publicKey", "walletAddress", "accountAddress"]) {
    const candidate = objectValue[key];
    if (typeof candidate === "string" && looksLikeAleoAddress(candidate)) {
      return candidate.trim();
    }
  }

  for (const key of ["account", "data", "result", "payload", "wallet", "user"]) {
    const nested = objectValue[key];
    const nestedAddress = extractAddressFromConnectResult(
      nested,
      depth + 1,
      localSeen,
    );
    if (nestedAddress) return nestedAddress;
  }

  const accounts = objectValue["accounts"];
  if (Array.isArray(accounts)) {
    for (const account of accounts) {
      const nestedAddress = extractAddressFromConnectResult(
        account,
        depth + 1,
        localSeen,
      );
      if (nestedAddress) return nestedAddress;
    }
  }

  return undefined;
};

const extractTransactionId = (
  value: unknown,
  depth = 0,
  seen?: Set<object>,
): string | undefined => {
  if (depth > 4 || value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === "string") {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : undefined;
  }

  if (typeof value !== "object") {
    return undefined;
  }

  const objectValue = value as Record<string, unknown>;
  const localSeen = seen ?? new Set<object>();
  if (localSeen.has(objectValue)) {
    return undefined;
  }
  localSeen.add(objectValue);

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
  for (const key of keys) {
    const candidate = objectValue[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  for (const key of ["transaction", "result", "data", "payload", "response"]) {
    const nested = objectValue[key];
    const nestedId = extractTransactionId(nested, depth + 1, localSeen);
    if (nestedId) return nestedId;
  }

  return undefined;
};

export class ShieldWalletAdapter extends BaseAleoWalletAdapter {
  readonly name = "Shield Wallet" as WalletName<"Shield Wallet">;

  url = "https://www.provable.com";

  readonly icon =
    "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0nNjQnIGhlaWdodD0nNjQnIHZpZXdCb3g9JzAgMCA2NCA2NCcgZmlsbD0nbm9uZScgeG1sbnM9J2h0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnJz48cmVjdCB3aWR0aD0nNjQnIGhlaWdodD0nNjQnIHJ4PScxNicgZmlsbD0nIzA5MEE3QScvPjxwYXRoIGQ9J00zMiAxNmwxNiA4djEyYzAgMTEtNy41IDIxLTE2IDI0LTguNS0zLTE2LTEzLTE2LTI0VjI0bDE2LTh6JyBmaWxsPScjRjFGNUY5Jy8+PHBhdGggZD0nTTIzIDMzbDcgN2wxMS0xMScgc3Ryb2tlPScjMDkwQTdBJyBzdHJva2Utd2lkdGg9JzQnIHN0cm9rZS1saW5lY2FwPSdyb3VuZCcgc3Ryb2tlLWxpbmVqb2luPSdyb3VuZCcvPjwvc3ZnPg==";

  private _window: ShieldWindow | undefined;

  network: Network = Network.TESTNET;

  decryptPermission: WalletDecryptPermission = WalletDecryptPermission.NoDecrypt;

  private _publicKey = "";

  _readyState: WalletReadyState =
    typeof window === "undefined" || typeof document === "undefined"
      ? WalletReadyState.UNSUPPORTED
      : WalletReadyState.NOT_DETECTED;

  // Intentionally named _shieldWallet so upstream status fallback can introspect it.
  private _shieldWallet: ShieldWalletLike | undefined;

  constructor(config?: LeoWalletAdapterConfig) {
    super();
    if (this._readyState !== WalletReadyState.UNSUPPORTED) {
      scopePollingDetectionStrategy(() => this._checkAvailability());
    }

    if (config?.isMobile) {
      this.url = `https://www.provable.com/browser?url=${config.mobileWebviewUrl}`;
    }
  }

  private _resolveInjectedWallet(): ShieldWalletLike | undefined {
    this._window = window as ShieldWindow;

    const nestedRoot = this._window.shieldwallet;
    if (nestedRoot && typeof nestedRoot === "object" && "aleo" in nestedRoot) {
      const nestedAleo = (nestedRoot as { aleo?: unknown }).aleo;
      if (isShieldLikeWallet(nestedAleo)) {
        return nestedAleo;
      }
    }
    if (isShieldLikeWallet(nestedRoot)) {
      return nestedRoot;
    }

    const direct = this._window.shieldWallet;
    if (isShieldLikeWallet(direct)) {
      return direct;
    }

    const legacy = this._window.shield;
    if (isShieldLikeWallet(legacy)) {
      return legacy;
    }

    return undefined;
  }

  private _checkAvailability(): boolean {
    let injected: ShieldWalletLike | undefined;
    try {
      injected = this._resolveInjectedWallet();
    } catch {
      this.readyState = WalletReadyState.NOT_DETECTED;
      return false;
    }
    this._shieldWallet = injected;

    if (injected) {
      this.readyState = WalletReadyState.INSTALLED;
      return true;
    }

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) {
      this.readyState = WalletReadyState.LOADABLE;
      return true;
    }

    return false;
  }

  private _readInjectedAddress(): string | undefined {
    if (typeof window === "undefined") {
      return undefined;
    }

    const win = window as ShieldWindow;
    const candidates: unknown[] = [];

    const nestedRoot = win.shieldwallet;
    if (nestedRoot && typeof nestedRoot === "object") {
      candidates.push(nestedRoot);
      if ("aleo" in nestedRoot) {
        candidates.push((nestedRoot as { aleo?: unknown }).aleo);
      }
    }

    candidates.push(win.shieldWallet, win.shield, this._shieldWallet);

    for (const candidate of candidates) {
      const parsed = extractAddressFromConnectResult(candidate);
      if (parsed) {
        return parsed;
      }
    }

    return undefined;
  }

  private async _invokeConnect(
    wallet: ShieldWalletLike,
    args: unknown[],
  ): Promise<unknown> {
    const connectFn = wallet.connect as (...params: unknown[]) => unknown;
    try {
      return await Promise.resolve(connectFn(...args));
    } catch (error) {
      if (!isExpiredDappSessionError(error)) {
        throw error;
      }

      // Some Shield versions return a stale-session error until the dapp channel is reset.
      try {
        await Promise.resolve(wallet.disconnect());
      } catch {
        // Ignore disconnect failures and retry connect once.
      }

      // Some Shield builds recover only after a no-arg handshake call.
      await sleep(120);
      try {
        await Promise.resolve(connectFn());
      } catch {
        // Ignore; continue with the requested signature.
      }
      return await Promise.resolve(connectFn(...args));
    }
  }

  private async _connectWithFallback(
    wallet: ShieldWalletLike,
    network: Network,
    decryptPermission: WalletDecryptPermission,
    programs?: string[],
  ): Promise<unknown> {
    const chainId = LEO_NETWORK_MAP[network];
    const signatures: unknown[][] = [
      // Official provablehq signature.
      [network, decryptPermission, programs],
      [network, decryptPermission],
      // Legacy Leo-style signatures used by some injected providers.
      [decryptPermission, chainId, programs],
      [decryptPermission, chainId],
      [chainId, decryptPermission, programs],
      [chainId, decryptPermission],
      // Minimal fallbacks.
      [network],
      [],
    ];

    const seen = new Set<string>();
    let lastError: unknown;

    for (const args of signatures) {
      const key = JSON.stringify(args);
      if (seen.has(key)) continue;
      seen.add(key);

      try {
        const result = await this._invokeConnect(wallet, args);
        return result;
      } catch (error) {
        if (isUserRejectedError(error)) {
          throw error;
        }
        lastError = error;

        // Keep trying alternate signatures for stale/legacy provider variants.
        if (isExpiredDappSessionError(error) || isLikelySignatureError(error)) {
          continue;
        }
      }
    }

    throw lastError ?? new WalletConnectionError("Connection failed");
  }

  async connect(
    network: Network,
    decryptPermission: WalletDecryptPermission,
    programs?: string[],
  ): Promise<Account> {
    try {
      if (this.readyState !== WalletReadyState.INSTALLED) {
        throw new WalletConnectionError("Shield Wallet is not available");
      }

      const injected = this._resolveInjectedWallet();
      this._shieldWallet = injected;
      if (!injected) {
        throw new WalletConnectionError("Shield Wallet provider not found");
      }

      const connectResult = await this._connectWithFallback(
        injected,
        network,
        decryptPermission,
        programs,
      );
      this.network = network;
      this.decryptPermission = decryptPermission;
      this._publicKey =
        extractAddressFromConnectResult(connectResult) ??
        extractAddressFromConnectResult(injected.publicKey) ??
        this._readInjectedAddress() ??
        "";

      if (!this._publicKey) {
        // Some providers set publicKey asynchronously shortly after connect resolves.
        for (let i = 0; i < 10; i += 1) {
          await sleep(120);
          const refreshed = this._resolveInjectedWallet();
          if (refreshed) {
            this._shieldWallet = refreshed;
            const refreshedAddress =
              extractAddressFromConnectResult(refreshed.publicKey) ??
              this._readInjectedAddress();
            if (refreshedAddress) {
              this._publicKey = refreshedAddress;
              break;
            }
          }
        }
      }

      if (!this._publicKey) {
        throw new WalletConnectionError("No address returned from wallet");
      }

      const account: Account = { address: this._publicKey };
      this.account = account;
      this.emit("connect", account);
      return account;
    } catch (err) {
      throw new WalletConnectionError(extractErrorMessage(err) || "Connection failed");
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this._shieldWallet?.disconnect();
      this._publicKey = "";
      this.account = undefined;
      this.emit("disconnect");
    } catch (err) {
      this.emit("error", err instanceof Error ? err : new Error(String(err)));
      throw new WalletDisconnectionError(
        err instanceof Error ? err.message : "Disconnection failed",
      );
    }
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet?.signMessage) {
        throw new WalletSignMessageError("Wallet does not support message signing");
      }

      const signature = await this._shieldWallet.signMessage(message);
      if (!signature) {
        throw new WalletSignMessageError("Failed to sign message");
      }
      return signature.signature;
    } catch (error) {
      throw new WalletSignMessageError(extractErrorMessage(error) || "Failed to sign message");
    }
  }

  async decrypt(
    cipherText: string,
    tpk?: string,
    programId?: string,
    functionName?: string,
    index?: number,
  ): Promise<string> {
    if (!this._shieldWallet || !this._publicKey) {
      throw new WalletNotConnectedError();
    }

    switch (this.decryptPermission) {
      case WalletDecryptPermission.NoDecrypt:
        throw new WalletDecryptionNotAllowedError();
      case WalletDecryptPermission.UponRequest:
      case WalletDecryptPermission.AutoDecrypt:
      case WalletDecryptPermission.OnChainHistory: {
        try {
          if (!this._shieldWallet.decrypt) {
            throw new WalletDecryptionError("Wallet does not support decrypt");
          }

          const result = await this._shieldWallet.decrypt(
            cipherText,
            tpk,
            programId,
            functionName,
            index,
          );
          return result.text;
        } catch (error) {
          throw new WalletDecryptionError(extractErrorMessage(error) || "Failed to decrypt");
        }
      }
      default:
        throw new WalletDecryptionError();
    }
  }

  async executeTransaction(
    options: TransactionOptions,
  ): Promise<{ transactionId: string }> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet) {
        throw new WalletTransactionError("Shield Wallet provider not found");
      }

      let result: unknown;

      // Prefer official Shield API when available.
      if (typeof this._shieldWallet.executeTransaction === "function") {
        result = await this._shieldWallet.executeTransaction({
          ...options,
          network: this.network,
        });
      } else {
        const requestData = {
          address: this._publicKey,
          chainId: LEO_NETWORK_MAP[this.network],
          fee: options.fee ?? 0.001,
          feePrivate: options.privateFee ?? false,
          transitions: [
            {
              program: options.program,
              functionName: options.function,
              inputs: options.inputs,
            },
          ],
        } as AleoTransaction;

        result = this._shieldWallet.requestTransaction
          ? await this._shieldWallet.requestTransaction(requestData)
          : await this._shieldWallet.requestExecution?.(requestData);
      }

      const transactionId = extractTransactionId(result);
      if (!transactionId) {
        throw new WalletTransactionError("Could not create transaction");
      }

      return { transactionId };
    } catch (error) {
      if (error instanceof WalletError) {
        throw error;
      }
      throw new WalletTransactionError(
        extractErrorMessage(error) || "Failed to execute transaction",
      );
    }
  }

  async transactionStatus(transactionId: string): Promise<TransactionStatusResponse> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet?.transactionStatus) {
        throw new WalletTransactionError(
          "Wallet does not support transaction status",
        );
      }

      const result = await this._shieldWallet.transactionStatus(transactionId);
      const parsed = extractShieldStatusResponse(result);
      if (!parsed?.status) {
        throw new WalletTransactionError("Could not get transaction status");
      }

      return parsed;
    } catch (error) {
      throw new WalletTransactionError(
        extractErrorMessage(error) || "Failed to get transaction status",
      );
    }
  }

  async requestRecords(program: string, includePlaintext: boolean): Promise<unknown[]> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet) {
        throw new WalletError("Shield Wallet provider not found");
      }

      const result = includePlaintext
        ? this._shieldWallet.requestRecordPlaintexts
          ? await this._shieldWallet.requestRecordPlaintexts(program)
          : await this._shieldWallet.requestRecords?.(program)
        : await this._shieldWallet.requestRecords?.(program);
      return result?.records || [];
    } catch (error) {
      throw new WalletError(extractErrorMessage(error) || "Failed to request records");
    }
  }

  async transitionViewKeys(transactionId: string): Promise<string[]> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet?.transitionViewKeys) {
        throw new WalletTransactionError(
          "Wallet does not support transitionViewKeys",
        );
      }

      const result = await this._shieldWallet.transitionViewKeys(transactionId);
      if (!Array.isArray(result)) {
        throw new WalletTransactionError("Could not get transitionViewKeys");
      }
      return result;
    } catch (error) {
      throw new WalletTransactionError(
        extractErrorMessage(error) || "Failed to get transitionViewKeys",
      );
    }
  }

  async requestTransactionHistory(program: string): Promise<TxHistoryResult> {
    if (!this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet?.requestTransactionHistory) {
        throw new WalletTransactionError(
          "Wallet does not support requestTransactionHistory",
        );
      }

      const result = await this._shieldWallet.requestTransactionHistory(program);
      if (!result || typeof result !== "object") {
        throw new WalletTransactionError("Could not get transaction history");
      }

      const rawTransactions = (result as { transactions?: unknown }).transactions;
      if (!Array.isArray(rawTransactions)) {
        throw new WalletTransactionError("Could not get transaction history");
      }

      const transactions = rawTransactions
        .map((entry) => {
          const txId =
            extractTransactionId(entry) ??
            (typeof entry === "object" && entry !== null
              ? extractTransactionId((entry as Record<string, unknown>)["transaction"])
              : undefined);
          if (!txId) return undefined;
          return {
            transactionId: txId,
            id: txId,
          };
        })
        .filter(
          (
            entry,
          ): entry is {
            transactionId: string;
            id: string;
          } => Boolean(entry),
        );

      if (transactions.length === 0) {
        throw new WalletTransactionError("Could not get transaction history");
      }

      return {
        transactions,
      };
    } catch (error) {
      throw new WalletTransactionError(
        extractErrorMessage(error) || "Failed to get transaction history",
      );
    }
  }

  async switchNetwork(_network: Network): Promise<void> {
    throw new MethodNotImplementedError("switchNetwork");
  }

  async executeDeployment(
    deployment: AleoDeployment,
  ): Promise<{ transactionId: string }> {
    if (!this._shieldWallet || !this._publicKey || !this.account) {
      throw new WalletNotConnectedError();
    }

    try {
      if (!this._shieldWallet.requestDeploy) {
        throw new WalletTransactionError(
          "Wallet does not support deployment requests",
        );
      }

      const result = await this._shieldWallet.requestDeploy({
        address: this._publicKey,
        chainId: LEO_NETWORK_MAP[this.network],
        program: deployment.program,
        fee: deployment.priorityFee,
        feePrivate: deployment.privateFee,
      });
      if (!result?.transactionId) {
        throw new WalletTransactionError("Could not create deployment");
      }
      return { transactionId: result.transactionId };
    } catch (error) {
      throw new WalletTransactionError(
        extractErrorMessage(error) || "Failed to execute deployment",
      );
    }
  }
}
