/**
 * A2A Client
 * 
 * Makes outbound A2A requests to peer agents.
 */

import type {
  AgentCard,
  A2APeerConfig,
  A2APeer,
  JsonRpcRequest,
  JsonRpcResponse,
  MessageSendParams,
  MessageSendResult,
  SendMessageOptions,
  SendMessageResponse,
} from "../shared/types.js";
import { validateAgentCard } from "../agent-card/generator.js";

// ═══════════════════════════════════════════════════════════════════════════
// HTTP Client
// ═══════════════════════════════════════════════════════════════════════════

interface RequestOptions {
  url: string;
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  timeout?: number;
}

async function httpRequest<T>(options: RequestOptions): Promise<T> {
  const { url, method, headers = {}, body, timeout = 30000 } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}: ${text || response.statusText}`);
    }

    return (await response.json()) as T;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timeout after ${timeout}ms`);
    }
    throw err;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// A2A Client Class
// ═══════════════════════════════════════════════════════════════════════════

export class A2AClient {
  private peers: Map<string, A2APeer> = new Map();

  /**
   * Register a peer from configuration
   */
  registerPeer(name: string, config: A2APeerConfig): void {
    // Normalize URL
    let url = config.url.replace(/\/+$/, "");
    
    // Ensure /a2a path
    if (!url.includes("/a2a")) {
      url = `${url}/a2a`;
    }

    this.peers.set(name, {
      name,
      url,
      auth: config.auth,
      status: "unknown",
    });
  }

  /**
   * Register multiple peers from config
   */
  registerPeers(peers: Record<string, A2APeerConfig>): void {
    for (const [name, config] of Object.entries(peers)) {
      this.registerPeer(name, config);
    }
  }

  /**
   * List all registered peers
   */
  listPeers(): A2APeer[] {
    return Array.from(this.peers.values());
  }

  /**
   * Get a peer by name
   */
  getPeer(name: string): A2APeer | undefined {
    return this.peers.get(name);
  }

  /**
   * Build authorization header for a peer
   */
  private getAuthHeaders(peer: A2APeer): Record<string, string> {
    const headers: Record<string, string> = {};
    
    if (peer.auth.bearer) {
      headers["Authorization"] = `Bearer ${peer.auth.bearer}`;
    }

    return headers;
  }

  /**
   * Fetch agent card from a peer
   */
  async getAgentCard(peerName: string): Promise<AgentCard> {
    const peer = this.peers.get(peerName);
    if (!peer) {
      throw new Error(`Unknown peer: ${peerName}`);
    }

    try {
      const card = await httpRequest<AgentCard>({
        url: `${peer.url}/agent-card`,
        method: "GET",
        headers: this.getAuthHeaders(peer),
        timeout: 10000,
      });

      // Validate the card
      const validation = validateAgentCard(card);
      if (!validation.valid) {
        throw new Error(`Invalid agent card: ${validation.errors.join(", ")}`);
      }

      // Update peer with card info
      peer.card = card;
      peer.lastSeen = new Date();
      peer.status = "connected";
      peer.error = undefined;

      return card;
    } catch (err) {
      peer.status = "error";
      peer.error = err instanceof Error ? err.message : String(err);
      throw err;
    }
  }

  /**
   * Send a message to a peer agent
   */
  async sendMessage(options: SendMessageOptions): Promise<SendMessageResponse> {
    const { peer: peerName, message, skillId, taskId, timeout = 60000 } = options;

    const peer = this.peers.get(peerName);
    if (!peer) {
      return { ok: false, error: `Unknown peer: ${peerName}` };
    }

    // Build JSON-RPC request
    const rpcId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    
    const params: MessageSendParams = {
      message: {
        role: "user",
        parts: [{ kind: "text", text: message }],
      },
    };

    if (skillId) {
      params.configuration = { skillId };
    }

    if (taskId) {
      params.taskId = taskId;
    }

    const rpcRequest: JsonRpcRequest<MessageSendParams> = {
      jsonrpc: "2.0",
      method: "message/send",
      id: rpcId,
      params,
    };

    try {
      const response = await httpRequest<JsonRpcResponse<MessageSendResult>>({
        url: `${peer.url}/tasks/send`,
        method: "POST",
        headers: this.getAuthHeaders(peer),
        body: rpcRequest,
        timeout,
      });

      // Update peer status
      peer.lastSeen = new Date();
      peer.status = "connected";
      peer.error = undefined;

      // Check for JSON-RPC error
      if ("error" in response) {
        return {
          ok: false,
          error: response.error.message,
          code: response.error.code,
        };
      }

      // Extract response text
      const result = response.result;
      let responseText: string | undefined;
      
      if (result.status.message) {
        const textParts = result.status.message.parts
          .filter((p) => p.kind === "text")
          .map((p) => (p as { kind: "text"; text: string }).text);
        responseText = textParts.join("\n");
      }

      return {
        ok: true,
        taskId: result.id,
        state: result.status.state,
        response: responseText,
        artifacts: result.artifacts,
      };
    } catch (err) {
      peer.status = "error";
      peer.error = err instanceof Error ? err.message : String(err);
      
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Check connectivity to all peers
   */
  async checkPeers(): Promise<Map<string, { ok: boolean; error?: string }>> {
    const results = new Map<string, { ok: boolean; error?: string }>();

    for (const [name] of this.peers) {
      try {
        await this.getAgentCard(name);
        results.set(name, { ok: true });
      } catch (err) {
        results.set(name, {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return results;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Singleton Instance
// ═══════════════════════════════════════════════════════════════════════════

let clientInstance: A2AClient | null = null;

/**
 * Get the global A2A client instance
 */
export function getA2AClient(): A2AClient {
  if (!clientInstance) {
    clientInstance = new A2AClient();
  }
  return clientInstance;
}

/**
 * Initialize the A2A client with peer configuration
 */
export function initA2AClient(peers: Record<string, A2APeerConfig>): A2AClient {
  const client = getA2AClient();
  client.registerPeers(peers);
  return client;
}
