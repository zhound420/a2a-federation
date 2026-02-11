/**
 * Clawdbot Integration Guide
 * 
 * This file demonstrates how to integrate A2A Federation into Clawdbot.
 * It's not meant to be run directly, but shows the integration points.
 */

import type { A2AConfig, TaskState } from "../shared/types.js";
import {
  initA2AFederation,
  createA2ARequestHandler,
  setMessageHandler,
  createA2ATool,
  isA2AEnabled,
  getA2AServerConfig,
  getPeerNames,
} from "../index.js";

// ═══════════════════════════════════════════════════════════════════════════
// Configuration Schema Addition
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Add to clawdbot.yaml schema (config/config.ts):
 * 
 * ```yaml
 * a2a:
 *   enabled: true
 *   
 *   identity:
 *     name: "Atticus"
 *     description: "Great horned owl. Research and home automation."
 *     provider: "zohair"
 *   
 *   server:
 *     enabled: true
 *     path: /a2a  # Optional, default: /a2a
 *     auth:
 *       bearer: "${A2A_BEARER_TOKEN}"
 *   
 *   skills:
 *     - id: "home-automation"
 *       name: "Home Automation"
 *       description: "Control lights, switches via Home Assistant"
 *       inputModes: ["text"]
 *       outputModes: ["text"]
 *     - id: "research"
 *       name: "Web Research"
 *       description: "Search and synthesize information"
 *       inputModes: ["text"]
 *       outputModes: ["text", "file"]
 *   
 *   peers:
 *     mordecai:
 *       url: "https://mordecai.tail1234.ts.net:9092"
 *       auth:
 *         bearer: "${MORDECAI_A2A_TOKEN}"
 * ```
 */

// ═══════════════════════════════════════════════════════════════════════════
// Gateway Integration (server-http.ts)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Add A2A request handler to gateway HTTP server.
 * 
 * In createGatewayHttpServer, add:
 */
export function integrateA2AIntoGateway(config: { a2a?: A2AConfig }) {
  // Check if A2A is enabled
  if (!isA2AEnabled(config)) {
    return null;
  }

  const serverConfig = getA2AServerConfig(config);
  if (!serverConfig.enabled) {
    return null;
  }

  // Create the request handler
  const handleA2ARequest = createA2ARequestHandler({
    basePath: serverConfig.path,
    bearerToken: serverConfig.bearerToken,
  });

  return handleA2ARequest;
}

/**
 * Example integration in server-http.ts handleRequest:
 * 
 * ```typescript
 * async function handleRequest(req, res) {
 *   // ... existing handlers ...
 *   
 *   // A2A Federation
 *   if (handleA2ARequest && await handleA2ARequest(req, res)) return;
 *   
 *   // ... rest of handlers ...
 * }
 * ```
 */

// ═══════════════════════════════════════════════════════════════════════════
// Server Startup Integration (server.impl.ts)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Initialize A2A during gateway startup.
 * 
 * In startGatewayServer, add:
 */
export function initializeA2AOnStartup(
  config: { a2a?: A2AConfig },
  baseUrl: string,
  clawdbotVersion: string
) {
  if (!isA2AEnabled(config)) {
    return;
  }

  const a2aConfig = config.a2a!;

  // Initialize federation
  const { client } = initA2AFederation({
    a2aConfig,
    baseUrl,
    clawdbotVersion,
  });

  // Set up message handler that integrates with agent sessions
  setMessageHandler(async ({ taskId, message, skillId }) => {
    // This would integrate with the agent chat system
    // For now, we'll use a simple implementation
    
    const textContent = message.parts
      .filter((p) => p.kind === "text")
      .map((p) => (p as { kind: "text"; text: string }).text)
      .join("\n");

    // In full integration:
    // 1. Create a new agent session for this A2A request
    // 2. Send the message through the normal chat flow
    // 3. Wait for response
    // 4. Return the result
    
    // Placeholder response for MVP:
    console.log(`[A2A] Task ${taskId}: ${textContent}`);
    console.log(`[A2A] Skill: ${skillId ?? "general"}`);

    return {
      state: "completed" as TaskState,
      response: {
        role: "agent",
        parts: [{ kind: "text", text: `Processed by ${a2aConfig.identity.name}` }],
      },
    };
  });

  // Log successful initialization
  console.log(`[A2A] Federation enabled as ${a2aConfig.identity.name}`);
  console.log(`[A2A] Server: ${baseUrl}${a2aConfig.server?.path ?? "/a2a"}`);
  console.log(`[A2A] Peers: ${getPeerNames(config).join(", ") || "none"}`);

  return { client };
}

// ═══════════════════════════════════════════════════════════════════════════
// Tool Integration (clawdbot-tools.ts)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Add A2A tool to agent tools.
 * 
 * In createClawdbotTools, add:
 */
export function createA2AToolForAgent(config: { a2a?: A2AConfig }) {
  if (!isA2AEnabled(config)) {
    return null;
  }

  const peerNames = getPeerNames(config);
  
  return createA2ATool({
    configuredPeers: peerNames,
  });
}

/**
 * Example integration in clawdbot-tools.ts:
 * 
 * ```typescript
 * const tools = [
 *   // ... existing tools ...
 * ];
 * 
 * // Add A2A tool if enabled
 * const a2aTool = createA2AToolForAgent(options?.config);
 * if (a2aTool) {
 *   tools.push(a2aTool);
 * }
 * ```
 */

// ═══════════════════════════════════════════════════════════════════════════
// Full Integration Example
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Complete integration example showing all pieces together.
 */
export async function fullIntegrationExample() {
  // Example config (would come from loadConfig())
  const config = {
    a2a: {
      enabled: true,
      identity: {
        name: "Atticus",
        description: "Great horned owl. Nocturnal excellence.",
        provider: "zohair",
      },
      server: {
        enabled: true,
        path: "/a2a",
        auth: {
          bearer: process.env.A2A_BEARER_TOKEN ?? "test-token",
        },
      },
      skills: [
        {
          id: "general",
          name: "General Assistant",
          description: "Chat, reasoning, and general assistance",
          inputModes: ["text"] as const,
          outputModes: ["text"] as const,
        },
      ],
      peers: {
        mordecai: {
          url: "https://mordecai.local:9092",
          auth: {
            bearer: process.env.MORDECAI_TOKEN ?? "mordecai-token",
          },
        },
      },
    } satisfies A2AConfig,
  };

  const baseUrl = "https://atticus.local:9092";
  const clawdbotVersion = "1.0.0";

  // 1. Initialize A2A
  const result = initializeA2AOnStartup(config, baseUrl, clawdbotVersion);
  if (!result) {
    console.log("A2A not enabled");
    return;
  }

  // 2. Create request handler for gateway
  const handleA2ARequest = integrateA2AIntoGateway(config);

  // 3. Create tool for agent
  const a2aTool = createA2AToolForAgent(config);

  console.log("A2A Integration complete:");
  console.log("- Request handler:", handleA2ARequest ? "created" : "disabled");
  console.log("- Tool:", a2aTool?.name ?? "disabled");
  console.log("- Client peers:", result.client.listPeers().length);
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  fullIntegrationExample().catch(console.error);
}
