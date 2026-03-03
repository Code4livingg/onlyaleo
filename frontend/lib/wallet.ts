declare global {
  interface Window {
    aleo?: {
      connect?: () => Promise<string | { address: string }>;
      request?: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      generateProof?: (args: { program: string; functionName: string; inputs: unknown[] }) => Promise<string>;
    };
  }
}

const readConnectedAddress = async (): Promise<string> => {
  const provider = window.aleo;
  if (!provider) {
    throw new Error("No Aleo wallet found in browser");
  }

  if (provider.connect) {
    const result = await provider.connect();
    return typeof result === "string" ? result : result.address;
  }

  if (provider.request) {
    const result = await provider.request({ method: "wallet_connect" });
    if (typeof result === "string") {
      return result;
    }

    if (result && typeof result === "object" && "address" in result) {
      return String((result as { address: unknown }).address);
    }
  }

  throw new Error("Wallet connect API is unavailable");
};

export const connectWallet = async (): Promise<string> => {
  if (typeof window === "undefined") {
    throw new Error("Wallet is available only in browser context");
  }

  return readConnectedAddress();
};

const fallbackProof = (resourceId: string): string => `mock-proof-${resourceId}-${Date.now()}`;

interface ProofInput {
  resourceId: string;
  recordCiphertext?: string;
}

const generateProof = async (functionName: string, input: ProofInput): Promise<string> => {
  const provider = window.aleo;

  if (!provider) {
    throw new Error("No Aleo wallet found");
  }

  if (!provider.generateProof || !input.recordCiphertext) {
    return fallbackProof(input.resourceId);
  }

  const proof = await provider.generateProof({
    program:
      functionName === "prove_subscription"
        ? "subscription_creator_xwnxp.aleo"
        : "ppv_creator_xwnxp.aleo",
    functionName,
    // Proof transitions require private record ownership + resource ID match.
    inputs: [input.recordCiphertext, input.resourceId],
  });

  return proof;
};

export const generateSubscriptionProof = (input: ProofInput): Promise<string> =>
  generateProof("prove_subscription", input);

export const generateContentProof = (input: ProofInput): Promise<string> =>
  generateProof("prove_content_access", input);

export {};
