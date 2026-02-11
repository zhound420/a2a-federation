/**
 * A2A Tool
 * 
 * Tool exposed to the agent for A2A federation operations:
 * - list_peers: List configured peers
 * - get_card: Fetch a peer's agent card
 * - send: Send a message to a peer agent
 */

import { Type, type TSchema } from "@sinclair/typebox";
import { getA2AClient } from "../client/client.js";

// ═══════════════════════════════════════════════════════════════════════════
// Tool Schema
// ═══════════════════════════════════════════════════════════════════════════

const A2A_ACTIONS = ["list_peers", "get_card", "send"] as const;

// Helper to create string enum (matches Clawdbot pattern)
function stringEnum<T extends readonly string[]>(
  values: T,
  options?: { description?: string }
): TSchema {
  return Type.Unsafe<T[number]>({
    type: "string",
    enum: [...values],
    ...options,
  });
}

const A2AToolSchema = Type.Object({
  action: stringEnum(A2A_ACTIONS, {
    description: "Action to perform: list_peers, get_card, or send",
  }),
  
  // For get_card and send
  peer: Type.Optional(Type.String({
    description: "Peer name from configuration (required for get_card and send)",
  })),
  
  // For send
  message: Type.Optional(Type.String({
    description: "Message to send to the peer agent (required for send)",
  })),
  skillId: Type.Optional(Type.String({
    description: "Target skill ID on the remote agent",
  })),
  taskId: Type.Optional(Type.String({
    description: "Existing task ID for multi-turn conversations",
  })),
  timeout: Type.Optional(Type.Number({
    description: "Request timeout in milliseconds (default: 60000)",
  })),
});

// ═══════════════════════════════════════════════════════════════════════════
// Tool Result Helpers
// ═══════════════════════════════════════════════════════════════════════════

interface ToolResult {
  content?: Array<{ type: "text"; text: string }>;
  [key: string]: unknown;
}

function jsonResult(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    data,
  };
}

function errorResult(message: string): ToolResult {
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    error: message,
  };
}

function textResult(text: string): ToolResult {
  return {
    content: [{ type: "text", text }],
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Tool Implementation
// ═══════════════════════════════════════════════════════════════════════════

interface A2AToolParams {
  action: typeof A2A_ACTIONS[number];
  peer?: string;
  message?: string;
  skillId?: string;
  taskId?: string;
  timeout?: number;
}

async function executeA2ATool(
  _toolCallId: string,
  args: unknown
): Promise<ToolResult> {
  const params = args as A2AToolParams;
  const { action, peer, message, skillId, taskId, timeout } = params;

  const client = getA2AClient();

  try {
    switch (action) {
      case "list_peers": {
        const peers = client.listPeers();
        
        if (peers.length === 0) {
          return textResult("No peers configured. Add peers in your clawdbot.yaml under a2a.peers");
        }

        const peerInfo = peers.map((p) => ({
          name: p.name,
          url: p.url,
          status: p.status,
          lastSeen: p.lastSeen?.toISOString(),
          cardName: p.card?.name,
          skills: p.card?.skills.map((s) => s.id),
          error: p.error,
        }));

        return jsonResult({ peers: peerInfo });
      }

      case "get_card": {
        if (!peer) {
          return errorResult("peer parameter is required for get_card action");
        }

        const card = await client.getAgentCard(peer);
        return jsonResult({
          peer,
          card: {
            name: card.name,
            description: card.description,
            url: card.url,
            version: card.version,
            provider: card.provider,
            capabilities: card.capabilities,
            skills: card.skills,
          },
        });
      }

      case "send": {
        if (!peer) {
          return errorResult("peer parameter is required for send action");
        }
        if (!message) {
          return errorResult("message parameter is required for send action");
        }

        const result = await client.sendMessage({
          peer,
          message,
          skillId,
          taskId,
          timeout,
        });

        if (!result.ok) {
          return errorResult(`Failed to send message: ${result.error}`);
        }

        // Format response nicely
        const output: Record<string, unknown> = {
          ok: true,
          peer,
          taskId: result.taskId,
          state: result.state,
        };

        if (result.response) {
          output.response = result.response;
        }

        if (result.artifacts && result.artifacts.length > 0) {
          output.artifacts = result.artifacts;
        }

        // If there's a response, show it prominently
        if (result.response) {
          return {
            content: [
              { type: "text", text: `${peer} responded:\n\n${result.response}` },
              { type: "text", text: `\n\n---\nTask: ${result.taskId} | State: ${result.state}` },
            ],
            ...output,
          };
        }

        return jsonResult(output);
      }

      default:
        return errorResult(`Unknown action: ${action}. Use list_peers, get_card, or send`);
    }
  } catch (err) {
    return errorResult(err instanceof Error ? err.message : String(err));
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Tool Definition (Clawdbot format)
// ═══════════════════════════════════════════════════════════════════════════

export interface A2AToolOptions {
  /** Optional: Provide context about which peers are configured */
  configuredPeers?: string[];
}

/**
 * Create the A2A tool for agent use
 * 
 * This follows Clawdbot's tool creation pattern.
 */
export function createA2ATool(options: A2AToolOptions = {}) {
  const peerList = options.configuredPeers?.length
    ? ` Configured peers: ${options.configuredPeers.join(", ")}.`
    : "";

  return {
    label: "A2A Federation",
    name: "a2a",
    description: `Communicate with peer agents via A2A protocol.${peerList} Actions: list_peers (show all peers), get_card (fetch agent capabilities), send (send a message).`,
    parameters: A2AToolSchema,
    execute: executeA2ATool,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Standalone execution (for testing)
// ═══════════════════════════════════════════════════════════════════════════

export { executeA2ATool, A2AToolSchema };
