const base = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8080";

interface ApiErrorPayload {
  error?: string;
  code?: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const throwApiError = async (res: Response): Promise<never> => {
  const payload = (await res.json().catch(() => ({}))) as ApiErrorPayload;
  throw new ApiError(payload.error ?? "Request failed", res.status, payload.code);
};

const postJson = async <T>(path: string, body: unknown): Promise<T> => {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    return throwApiError(res);
  }

  return (await res.json()) as T;
};

const getJson = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${base}${path}`, { cache: "no-store" });
  if (!res.ok) {
    return throwApiError(res);
  }
  return (await res.json()) as T;
};

export interface Creator {
  id: string;
  walletAddress: string;
  creatorFieldId: string;
  handle: string;
  displayName: string | null;
  bio: string | null;
  avatarObjectKey: string | null;
  subscriptionPriceMicrocredits: string | null;
  isVerified: boolean;
  createdAt: string;
}

export interface Content {
  id: string;
  contentFieldId: string;
  title: string;
  description: string | null;
  kind: string;
  ppvPriceMicrocredits: string | null;
  isPublished: boolean;
  thumbObjectKey: string | null;
  createdAt: string;
}

export interface CreatorWithContent extends Creator {
  contents: Content[];
}

export interface ContentDetails extends Content {
  creatorId: string;
  mimeType: string;
  sizeBytes: string;
  chunkSizeBytes: number;
  chunkCount: number;
  creator: {
    handle: string;
    displayName: string | null;
    creatorFieldId: string;
    walletAddress: string;
    subscriptionPriceMicrocredits: string;
    isVerified: boolean;
  };
}

export interface PaymentVerificationResponse {
  ok: boolean;
  kind: "subscription" | "ppv";
  txId: string;
  creatorHandle?: string;
  creatorFieldId?: string;
  contentId?: string;
  contentFieldId?: string;
  priceMicrocredits: string;
  verifiedAt: string;
}

export interface CreateSessionResponse {
  sessionToken: string;
  sessionId: string;
  expiresAt: number;
}

export type WalletRole = "user" | "creator";

export interface WalletRoleResponse {
  role: WalletRole | null;
  locked: boolean;
}

export interface SessionProofPayload {
  txId: string;
  programId?: string;
  functionName?: string;
}

export type VerifyPurchaseRequest =
  | {
    kind: "subscription";
    txId: string;
    creatorHandle: string;
    walletAddressHint?: string;
  }
  | {
    kind: "ppv";
    txId: string;
    contentId: string;
    walletAddressHint?: string;
  };

export type CreateSessionRequest =
  | {
    mode: "subscription";
    creatorHandle: string;
    proof: SessionProofPayload;
    proofTxId?: string;
    walletAddressHint?: string;
  }
  | {
    mode: "ppv";
    contentId: string;
    proof: SessionProofPayload;
    proofTxId?: string;
    walletAddressHint?: string;
  }
  | {
    // Direct: issue session from the buy_content purchase tx — no prove_ call needed
    mode: "ppv-direct";
    contentId: string;
    purchaseTxId: string;
    walletAddressHint?: string;
  }
  | {
    // Direct: issue session from the subscribe purchase tx — no prove_ call needed
    mode: "subscription-direct";
    creatorHandle: string;
    purchaseTxId: string;
    walletAddressHint?: string;
  };

export const fetchCreators = (): Promise<{ creators: Creator[] }> => getJson("/api/creators");

export const fetchCreatorByHandle = (handle: string): Promise<{ creator: CreatorWithContent }> =>
  getJson(`/api/creators/${handle}`);

export const fetchCreatorByWallet = (walletAddress: string): Promise<{ creator: CreatorWithContent }> =>
  getJson(`/api/creators/by-wallet/${encodeURIComponent(walletAddress)}`);

export const fetchContentById = (contentId: string): Promise<{ content: ContentDetails }> =>
  getJson(`/api/content/${contentId}`);

export const verifyPurchase = (body: VerifyPurchaseRequest): Promise<PaymentVerificationResponse> =>
  postJson("/api/subscriptions/verify", body);

export const createSession = (body: CreateSessionRequest): Promise<CreateSessionResponse> =>
  postJson("/api/sessions/create", body);

export const fetchWalletRoleLock = (walletAddress: string): Promise<WalletRoleResponse> =>
  getJson(`/api/roles/${encodeURIComponent(walletAddress)}`);

export const claimWalletRoleLock = (
  walletAddress: string,
  role: WalletRole,
): Promise<WalletRoleResponse> => postJson("/api/roles/claim", { walletAddress, role });
