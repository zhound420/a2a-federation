/**
 * OpenClaw A2A Federation
 * 
 * Agent-to-Agent (A2A) protocol implementation for OpenClaw.
 * Enables agents to discover each other, share capabilities, and delegate tasks.
 * 
 * @example
 * ```typescript
 * import { initA2AFederation, createA2ATool, getA2AClient } from '@openclaw/a2a-federation';
 * 
 * // Initialize from config
 * const { client } = initA2AFederation({
 *   a2aConfig: config.a2a,
 *   baseUrl: 'https://myagent.tailnet.ts.net:9092',
 *   clawdbotVersion: '1.0.0',
 * });
 * 
 * // Add the tool to agent tools
 * tools.push(createA2ATool({ configuredPeers: ['mordecai', 'corvus'] }));
 * 
 * // Send a message
 * const result = await client.sendMessage({
 *   peer: 'mordecai',
 *   message: 'Build the iOS app',
 *   skillId: 'xcode-build',
 * });
 * ```
 */

// Re-export types
export type {
  AgentCard,
  AgentCardSkill,
  AgentCardCapabilities,
  AgentCardProvider,
  AgentCardAuthScheme,
  A2AConfig,
  A2AIdentityConfig,
  A2AServerConfig,
  A2ASkillConfig,
  A2APeerConfig,
  A2APeer,
  Task,
  TaskState,
  TaskStatus,
  Message,
  MessagePart,
  TextPart,
  FilePart,
  DataPart,
  Artifact,
  JsonRpcRequest,
  JsonRpcResponse,
  SendMessageOptions,
  SendMessageResponse,
} from "./shared/types.js";

export { JSON_RPC_ERRORS } from "./shared/types.js";

// Re-export agent card generation
export {
  generateAgentCard,
  validateAgentCard,
  findSkill,
  type GenerateAgentCardOptions,
} from "./agent-card/generator.js";

// Re-export server components
export {
  createA2ARequestHandler,
  initA2AHandlers,
  setMessageHandler,
  taskStore,
  type A2AServerOptions,
  type A2AHandlerContext,
  type MessageHandler,
} from "./server/handlers.js";

export {
  extractBearerToken,
  verifyBearerAuth,
  a2aAuthMiddleware,
  sendUnauthorized,
  type A2AAuthResult,
} from "./server/auth.js";

// Re-export client
export {
  A2AClient,
  getA2AClient,
  initA2AClient,
} from "./client/client.js";

// Re-export tool
export {
  createA2ATool,
  executeA2ATool,
  A2AToolSchema,
  type A2AToolOptions,
} from "./tool/a2a-tool.js";

// ═══════════════════════════════════════════════════════════════════════════
// Convenience Initialization
// ═══════════════════════════════════════════════════════════════════════════

import type { A2AConfig } from "./shared/types.js";
import { initA2AHandlers, type A2AHandlerContext } from "./server/handlers.js";
import { initA2AClient, type A2AClient } from "./client/client.js";

export interface A2AFederationOptions {
  /** A2A configuration */
  a2aConfig: A2AConfig;
  
  /** Base URL where this agent is accessible */
  baseUrl: string;
  
  /** OpenClaw version string */
  clawdbotVersion?: string;
}

/**
 * Initialize A2A Federation
 * 
 * Sets up both the server handlers (for incoming requests) and client (for outgoing requests).
 * 
 * @example
 * ```typescript
 * const { client } = initA2AFederation({
 *   a2aConfig: {
 *     enabled: true,
 *     identity: { name: "Atticus", description: "Owl agent" },
 *     server: { enabled: true, auth: { bearer: "secret-token" } },
 *     peers: {
 *       mordecai: { url: "https://mac.tailnet.ts:9092", auth: { bearer: "peer-token" } }
 *     }
 *   },
 *   baseUrl: "https://atticus.tailnet.ts:9092",
 * });
 * ```
 */
export function initA2AFederation(options: A2AFederationOptions): {
  client: A2AClient;
} {
  const { a2aConfig, baseUrl, clawdbotVersion } = options;

  // Initialize server handlers
  const handlerContext: A2AHandlerContext = {
    a2aConfig,
    baseUrl,
    clawdbotVersion,
  };
  initA2AHandlers(handlerContext);

  // Initialize client with peers
  const peers = a2aConfig.peers ?? {};
  const client = initA2AClient(peers);

  return { client };
}

/**
 * Check if A2A is enabled in configuration
 */
export function isA2AEnabled(config: { a2a?: A2AConfig }): boolean {
  return config.a2a?.enabled === true;
}

/**
 * Get A2A server configuration
 */
export function getA2AServerConfig(config: { a2a?: A2AConfig }): {
  enabled: boolean;
  port?: number;
  path?: string;
  bearerToken?: string;
} {
  const a2a = config.a2a;
  if (!a2a?.enabled || !a2a.server?.enabled) {
    return { enabled: false };
  }

  return {
    enabled: true,
    port: a2a.server.port,
    path: a2a.server.path ?? "/a2a",
    bearerToken: a2a.server.auth?.bearer,
  };
}

/**
 * Get peer names from configuration
 */
export function getPeerNames(config: { a2a?: A2AConfig }): string[] {
  return Object.keys(config.a2a?.peers ?? {});
}