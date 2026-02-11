/**
 * A2A Server HTTP Handlers
 * 
 * Implements:
 * - GET /a2a/agent-card - Return agent card
 * - POST /a2a/tasks/send - JSON-RPC message/send
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type {
  JsonRpcRequest,
  JsonRpcResponse,
  MessageSendParams,
  MessageSendResult,
  Task,
  TaskState,
  Message,
  A2AConfig,
} from "../shared/types.js";
import { JSON_RPC_ERRORS } from "../shared/types.js";
import { generateAgentCard, findSkill } from "../agent-card/generator.js";
import { a2aAuthMiddleware } from "./auth.js";

// ═══════════════════════════════════════════════════════════════════════════
// HTTP Utilities
// ═══════════════════════════════════════════════════════════════════════════

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sendJsonRpc<T>(
  res: ServerResponse,
  id: string | number,
  result: T
): void {
  const response: JsonRpcResponse<T> = {
    jsonrpc: "2.0",
    id,
    result,
  };
  sendJson(res, 200, response);
}

function sendJsonRpcError(
  res: ServerResponse,
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): void {
  const response: JsonRpcResponse = {
    jsonrpc: "2.0",
    id,
    error: { code, message, data },
  };
  // HTTP status based on error type
  const httpStatus = code === JSON_RPC_ERRORS.UNAUTHORIZED ? 401 : 200;
  sendJson(res, httpStatus, response);
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = 1024 * 1024
): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    let done = false;
    let total = 0;
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        done = true;
        resolve({ ok: false, error: "Payload too large" });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve({ ok: false, error: "Empty request body" });
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve({ ok: true, value: parsed });
      } catch {
        resolve({ ok: false, error: "Invalid JSON" });
      }
    });

    req.on("error", (err) => {
      if (done) return;
      done = true;
      resolve({ ok: false, error: String(err) });
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Task Store (In-memory for Phase 1)
// ═══════════════════════════════════════════════════════════════════════════

interface TaskEntry {
  task: Task;
  createdAt: Date;
  updatedAt: Date;
}

const tasks = new Map<string, TaskEntry>();

// Cleanup old tasks periodically (keep for 1 hour)
const TASK_TTL_MS = 60 * 60 * 1000;

function cleanupOldTasks(): void {
  const now = Date.now();
  for (const [id, entry] of tasks) {
    if (now - entry.updatedAt.getTime() > TASK_TTL_MS) {
      tasks.delete(id);
    }
  }
}

// Run cleanup every 5 minutes
setInterval(cleanupOldTasks, 5 * 60 * 1000);

function createTask(id: string, state: TaskState): Task {
  const now = new Date().toISOString();
  const task: Task = {
    id,
    status: {
      state,
      timestamp: now,
    },
    history: [],
  };
  tasks.set(id, {
    task,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return task;
}

function updateTask(id: string, update: Partial<Task>): Task | undefined {
  const entry = tasks.get(id);
  if (!entry) return undefined;
  
  Object.assign(entry.task, update);
  entry.updatedAt = new Date();
  return entry.task;
}

function getTask(id: string): Task | undefined {
  return tasks.get(id)?.task;
}

// ═══════════════════════════════════════════════════════════════════════════
// Message Handler Interface
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Handler function that processes incoming A2A messages
 * This will be provided by the gateway integration
 */
export type MessageHandler = (params: {
  taskId: string;
  message: Message;
  skillId?: string;
}) => Promise<{
  state: TaskState;
  response?: Message;
  artifacts?: Task["artifacts"];
}>;

// Default handler that just echoes (for testing)
let messageHandler: MessageHandler = async ({ message }) => {
  const textParts = message.parts
    .filter((p) => p.kind === "text")
    .map((p) => (p as { kind: "text"; text: string }).text)
    .join("\n");

  return {
    state: "completed" as TaskState,
    response: {
      role: "agent",
      parts: [{ kind: "text", text: `Received: ${textParts}` }],
    },
  };
};

/**
 * Set the message handler (called by gateway integration)
 */
export function setMessageHandler(handler: MessageHandler): void {
  messageHandler = handler;
}

// ═══════════════════════════════════════════════════════════════════════════
// Handler Context
// ═══════════════════════════════════════════════════════════════════════════

export interface A2AHandlerContext {
  a2aConfig: A2AConfig;
  baseUrl: string;
  clawdbotVersion?: string;
}

let handlerContext: A2AHandlerContext | null = null;

/**
 * Initialize the A2A handler context
 */
export function initA2AHandlers(context: A2AHandlerContext): void {
  handlerContext = context;
}

/**
 * Get the current handler context (throws if not initialized)
 */
function getContext(): A2AHandlerContext {
  if (!handlerContext) {
    throw new Error("A2A handlers not initialized");
  }
  return handlerContext;
}

// ═══════════════════════════════════════════════════════════════════════════
// Endpoint Handlers
// ═══════════════════════════════════════════════════════════════════════════

/**
 * GET /a2a/agent-card
 */
async function handleGetAgentCard(
  _req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const ctx = getContext();
  const card = generateAgentCard({
    a2aConfig: ctx.a2aConfig,
    baseUrl: ctx.baseUrl,
    clawdbotVersion: ctx.clawdbotVersion,
  });
  sendJson(res, 200, card);
}

/**
 * POST /a2a/tasks/send - JSON-RPC message/send
 */
async function handleTasksSend(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const ctx = getContext();
  
  // Parse JSON body
  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    sendJsonRpcError(res, null, JSON_RPC_ERRORS.PARSE_ERROR, bodyResult.error);
    return;
  }

  const body = bodyResult.value as JsonRpcRequest<MessageSendParams>;

  // Validate JSON-RPC structure
  if (body.jsonrpc !== "2.0") {
    sendJsonRpcError(res, body.id ?? null, JSON_RPC_ERRORS.INVALID_REQUEST, "jsonrpc must be '2.0'");
    return;
  }

  if (body.method !== "message/send") {
    sendJsonRpcError(res, body.id, JSON_RPC_ERRORS.METHOD_NOT_FOUND, `Unknown method: ${body.method}`);
    return;
  }

  if (!body.id) {
    sendJsonRpcError(res, null, JSON_RPC_ERRORS.INVALID_REQUEST, "id is required");
    return;
  }

  // Validate params
  const params = body.params;
  if (!params || !params.message) {
    sendJsonRpcError(res, body.id, JSON_RPC_ERRORS.INVALID_PARAMS, "message is required");
    return;
  }

  if (!params.message.parts || !Array.isArray(params.message.parts)) {
    sendJsonRpcError(res, body.id, JSON_RPC_ERRORS.INVALID_PARAMS, "message.parts must be an array");
    return;
  }

  // Validate skill if specified
  const skillId = params.configuration?.skillId;
  if (skillId) {
    const card = generateAgentCard({
      a2aConfig: ctx.a2aConfig,
      baseUrl: ctx.baseUrl,
    });
    const skill = findSkill(card, skillId);
    if (!skill) {
      sendJsonRpcError(res, body.id, JSON_RPC_ERRORS.SKILL_NOT_FOUND, `Skill not found: ${skillId}`);
      return;
    }
  }

  // Create or continue task
  const taskId = params.taskId ?? randomUUID();
  let task = getTask(taskId);
  
  if (!task) {
    task = createTask(taskId, "submitted");
  }

  // Add user message to history
  task.history = task.history ?? [];
  task.history.push(params.message);

  // Update status to working
  task.status = {
    state: "working",
    timestamp: new Date().toISOString(),
  };
  updateTask(taskId, task);

  try {
    // Process the message
    const result = await messageHandler({
      taskId,
      message: params.message,
      skillId,
    });

    // Update task with result
    task.status = {
      state: result.state,
      timestamp: new Date().toISOString(),
      message: result.response,
    };

    if (result.response) {
      task.history.push(result.response);
    }

    if (result.artifacts) {
      task.artifacts = result.artifacts;
    }

    updateTask(taskId, task);

    // Send response
    const responseResult: MessageSendResult = {
      id: taskId,
      status: task.status,
      history: task.history,
      artifacts: task.artifacts,
    };

    sendJsonRpc(res, body.id, responseResult);
  } catch (err) {
    // Task failed
    task.status = {
      state: "failed",
      timestamp: new Date().toISOString(),
    };
    updateTask(taskId, task);

    sendJsonRpcError(
      res,
      body.id,
      JSON_RPC_ERRORS.INTERNAL_ERROR,
      err instanceof Error ? err.message : "Task execution failed"
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Request Handler
// ═══════════════════════════════════════════════════════════════════════════

export interface A2AServerOptions {
  basePath?: string; // Default: /a2a
  bearerToken?: string;
}

/**
 * Create the A2A HTTP request handler
 * 
 * This is designed to be integrated with the existing gateway HTTP server.
 * Returns true if the request was handled, false otherwise.
 */
export function createA2ARequestHandler(options: A2AServerOptions = {}) {
  const basePath = (options.basePath ?? "/a2a").replace(/\/+$/, "");
  const bearerToken = options.bearerToken;

  return async function handleA2ARequest(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    
    // Check if this is an A2A request
    if (!url.pathname.startsWith(basePath)) {
      return false;
    }

    // Authenticate
    if (a2aAuthMiddleware(req, res, bearerToken)) {
      return true; // Request rejected
    }

    // Route to handlers
    const subPath = url.pathname.slice(basePath.length) || "/";

    try {
      if (req.method === "GET" && subPath === "/agent-card") {
        await handleGetAgentCard(req, res);
        return true;
      }

      if (req.method === "POST" && subPath === "/tasks/send") {
        await handleTasksSend(req, res);
        return true;
      }

      // Not found
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Not Found" }));
      return true;
    } catch (err) {
      // Internal error
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({
        error: err instanceof Error ? err.message : "Internal Server Error",
      }));
      return true;
    }
  };
}

/**
 * Export task management functions for testing
 */
export const taskStore = {
  get: getTask,
  create: createTask,
  update: updateTask,
  clear: () => tasks.clear(),
};
