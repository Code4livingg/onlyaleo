import { env } from "../config/env.js";

export type ExplorerTxType = "deploy" | "execute" | "fee" | "mint" | "unknown";

export interface ExplorerTransitionIO {
  type: string;
  id?: string;
  value?: string;
  tag?: string;
}

export interface ExplorerTransition {
  id: string;
  program: string;
  function: string;
  inputs: ExplorerTransitionIO[];
  outputs: ExplorerTransitionIO[];
}

export interface ExplorerExecuteTx {
  type: "execute";
  id: string;
  execution: {
    transitions: ExplorerTransition[];
    global_state_root?: string;
    proof?: string;
  };
  fee?: {
    transition?: ExplorerTransition;
    global_state_root?: string;
    proof?: string;
  };
}

export interface ExplorerDeployTx {
  type: "deploy";
  id: string;
  owner?: {
    address?: string;
  };
  deployment?: unknown;
  fee?: unknown;
}

export type ExplorerTx = ExplorerExecuteTx | ExplorerDeployTx | { type: string; id: string; [k: string]: unknown };

export class ExplorerRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ExplorerRequestError";
    this.status = status;
  }
}

export const isExecuteTx = (tx: ExplorerTx): tx is ExplorerExecuteTx => {
  return (
    tx.type === "execute" &&
    typeof (tx as { execution?: unknown }).execution === "object" &&
    !!(tx as { execution?: { transitions?: unknown } }).execution?.transitions &&
    Array.isArray((tx as { execution: { transitions: unknown } }).execution.transitions)
  );
};

const txUrl = (txId: string): string => {
  // Leo CLI uses `${ENDPOINT}/${NETWORK}/transaction/${id}`.
  const base = env.aleoEndpoint.replace(/\/+$/, "");
  const network = env.aleoNetwork;
  return `${base}/${network}/transaction/${txId}`;
};

export const fetchExplorerTx = async (txId: string): Promise<ExplorerTx> => {
  const res = await fetch(txUrl(txId), {
    headers: { Accept: "application/json" },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ExplorerRequestError(res.status, `Explorer fetch failed (${res.status}): ${body.slice(0, 200)}`);
  }

  return (await res.json()) as ExplorerTx;
};

export const extractFeePayerAddress = (tx: ExplorerTx): string | undefined => {
  if (!isExecuteTx(tx)) return undefined;
  const feeValue = tx.fee?.transition?.outputs?.[0]?.value;
  if (!feeValue) return undefined;

  const match = feeValue.match(/aleo1[0-9a-z]{10,}/i);
  return match?.[0];
};
