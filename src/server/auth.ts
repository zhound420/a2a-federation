/**
 * A2A Server Authentication Middleware
 * 
 * Handles bearer token authentication for A2A endpoints.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";

export type A2AAuthResult =
  | {
      ok: true;
      method: "bearer" | "mtls";
    }
  | {
      ok: false;
      reason: "missing_token" | "invalid_token" | "missing_config";
    };

/**
 * Timing-safe string comparison
 */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Extract bearer token from Authorization header
 */
export function extractBearerToken(req: IncomingMessage): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth !== "string") return undefined;
  
  const trimmed = auth.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return undefined;
  
  return trimmed.slice(7).trim() || undefined;
}

/**
 * Verify bearer token authentication
 */
export function verifyBearerAuth(
  req: IncomingMessage,
  expectedToken: string | undefined
): A2AAuthResult {
  if (!expectedToken) {
    return { ok: false, reason: "missing_config" };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return { ok: false, reason: "missing_token" };
  }

  if (!safeEqual(token, expectedToken)) {
    return { ok: false, reason: "invalid_token" };
  }

  return { ok: true, method: "bearer" };
}

/**
 * Send 401 Unauthorized response
 */
export function sendUnauthorized(
  res: ServerResponse,
  message: string = "Unauthorized"
): void {
  res.statusCode = 401;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("WWW-Authenticate", 'Bearer realm="a2a"');
  res.end(JSON.stringify({ error: message }));
}

/**
 * A2A authentication middleware
 * Returns true if request was handled (unauthorized), false if auth passed
 */
export function a2aAuthMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  expectedToken: string | undefined
): boolean {
  const result = verifyBearerAuth(req, expectedToken);
  
  if (!result.ok) {
    let message: string;
    switch (result.reason) {
      case "missing_token":
        message = "Authorization header with Bearer token required";
        break;
      case "invalid_token":
        message = "Invalid bearer token";
        break;
      case "missing_config":
        message = "A2A authentication not configured";
        break;
      default:
        message = "Unauthorized";
    }
    sendUnauthorized(res, message);
    return true; // Request handled (rejected)
  }

  return false; // Auth passed, continue processing
}
