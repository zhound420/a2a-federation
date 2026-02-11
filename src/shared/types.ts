/**
 * A2A Federation - Shared Types
 * Based on A2A protocol specification
 */

// ═══════════════════════════════════════════════════════════════════════════
// Agent Card Types
// ═══════════════════════════════════════════════════════════════════════════

export interface AgentCardProvider {
  organization: string;
  url?: string;
}

export interface AgentCardCapabilities {
  streaming: boolean;
  pushNotifications: boolean;
  stateTransitionHistory?: boolean;
}

export interface AgentCardAuthScheme {
  schemes: Array<"bearer" | "basic" | "apiKey">;
  credentials?: string; // For discovery; actual tokens not exposed
}

export interface AgentCardSkill {
  id: string;
  name: string;
  description: string;
  inputModes: Array<"text" | "file" | "data">;
  outputModes: Array<"text" | "file" | "data">;
  examples?: string[];
  tags?: string[];
}

export interface AgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  provider: AgentCardProvider;
  capabilities: AgentCardCapabilities;
  authentication: AgentCardAuthScheme;
  skills: AgentCardSkill[];
  documentationUrl?: string;
  // Extensions
  clawdbotVersion?: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// JSON-RPC 2.0 Types
// ═══════════════════════════════════════════════════════════════════════════

export interface JsonRpcRequest<T = unknown> {
  jsonrpc: "2.0";
  method: string;
  id: string | number;
  params?: T;
}

export interface JsonRpcSuccessResponse<T = unknown> {
  jsonrpc: "2.0";
  id: string | number;
  result: T;
}

export interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type JsonRpcResponse<T = unknown> = JsonRpcSuccessResponse<T> | JsonRpcErrorResponse;

// Standard JSON-RPC error codes
export const JSON_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  // A2A-specific errors (server error range)
  TASK_NOT_FOUND: -32000,
  TASK_CANCELLED: -32001,
  SKILL_NOT_FOUND: -32002,
  UNAUTHORIZED: -32003,
} as const;

// ═══════════════════════════════════════════════════════════════════════════
// A2A Message Types
// ═══════════════════════════════════════════════════════════════════════════

export interface TextPart {
  kind: "text";
  text: string;
}

export interface FilePart {
  kind: "file";
  file: {
    name?: string;
    mimeType?: string;
    bytes?: string; // base64
    uri?: string;
  };
}

export interface DataPart {
  kind: "data";
  data: Record<string, unknown>;
}

export type MessagePart = TextPart | FilePart | DataPart;

export interface Message {
  role: "user" | "agent";
  parts: MessagePart[];
}

export interface TaskConfiguration {
  skillId?: string;
  acceptedOutputModes?: string[];
  blocking?: boolean;
  pushNotificationConfig?: {
    url: string;
    authentication?: {
      schemes: string[];
      credentials?: string;
    };
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// A2A Task Types
// ═══════════════════════════════════════════════════════════════════════════

export type TaskState =
  | "submitted"
  | "working"
  | "input-required"
  | "completed"
  | "failed"
  | "cancelled";

export interface TaskStatus {
  state: TaskState;
  timestamp: string;
  message?: Message;
}

export interface Artifact {
  name?: string;
  description?: string;
  parts: MessagePart[];
  index?: number;
  append?: boolean;
  lastChunk?: boolean;
}

export interface Task {
  id: string;
  status: TaskStatus;
  history?: Message[];
  artifacts?: Artifact[];
  metadata?: Record<string, unknown>;
}

// ═══════════════════════════════════════════════════════════════════════════
// message/send Request/Response
// ═══════════════════════════════════════════════════════════════════════════

export interface MessageSendParams {
  message: Message;
  configuration?: TaskConfiguration;
  taskId?: string; // For multi-turn conversations
}

export interface MessageSendResult {
  id: string;
  status: TaskStatus;
  history?: Message[];
  artifacts?: Artifact[];
}

// ═══════════════════════════════════════════════════════════════════════════
// A2A Configuration Types
// ═══════════════════════════════════════════════════════════════════════════

export interface A2AIdentityConfig {
  name: string;
  description?: string;
  provider?: string;
}

export interface A2AAuthConfig {
  bearer?: string;
  mtls?: {
    ca: string;
    cert: string;
    key: string;
  };
}

export interface A2AServerConfig {
  enabled: boolean;
  port?: number;
  path?: string;
  auth: A2AAuthConfig;
}

export interface A2ASkillConfig {
  id: string;
  name: string;
  description: string;
  inputModes?: Array<"text" | "file" | "data">;
  outputModes?: Array<"text" | "file" | "data">;
  examples?: string[];
  tags?: string[];
}

export interface A2APeerConfig {
  url: string;
  auth: A2AAuthConfig;
  ca?: string;
  skills?: string[]; // Allowed skill IDs (undefined = all)
}

export interface A2AConfig {
  enabled: boolean;
  identity: A2AIdentityConfig;
  server?: A2AServerConfig;
  skills?: A2ASkillConfig[];
  peers?: Record<string, A2APeerConfig>;
}

// ═══════════════════════════════════════════════════════════════════════════
// Client Types
// ═══════════════════════════════════════════════════════════════════════════

export interface A2APeer {
  name: string;
  url: string;
  auth: A2AAuthConfig;
  card?: AgentCard;
  lastSeen?: Date;
  status: "unknown" | "connected" | "error";
  error?: string;
}

export interface SendMessageOptions {
  peer: string;
  message: string;
  skillId?: string;
  taskId?: string;
  timeout?: number;
}

export interface SendMessageResult {
  ok: true;
  taskId: string;
  state: TaskState;
  response?: string;
  artifacts?: Artifact[];
}

export interface SendMessageError {
  ok: false;
  error: string;
  code?: number;
}

export type SendMessageResponse = SendMessageResult | SendMessageError;
