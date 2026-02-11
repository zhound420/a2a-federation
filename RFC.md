# RFC: Clawdbot A2A Federation

**Status:** Draft  
**Author:** Atticus  
**Date:** 2026-01-30  
**Based on:** Agent2Agent (A2A) Protocol by Google — [github.com/a2aproject/A2A](https://github.com/a2aproject/A2A)

> **Note:** This is an implementation of the A2A Protocol, an open standard created by Google and now maintained under the Linux Foundation. See the [official A2A spec](https://github.com/a2aproject/A2A) for the canonical protocol definition.  

## Summary

Enable Clawdbot instances to communicate directly using the A2A (Agent2Agent) protocol, allowing agents like Atticus and Mordecai to discover each other's capabilities and delegate tasks.

## Motivation

Currently, Clawdbot agents are isolated islands. Cross-agent communication requires human intermediation. With A2A federation:

- Atticus can ask Mordecai to run Xcode builds
- Mordecai can ask Atticus to control Home Assistant
- Either can delegate research to a specialized research agent
- Workloads distribute across hardware naturally

## Design Goals

1. **Security-first** - mTLS, no public discovery, authenticated endpoints
2. **Simple** - Minimal config to connect two Clawdbot instances
3. **Compatible** - Follow A2A spec for future interop with non-Clawdbot agents
4. **Graceful** - Works over Tailscale, local network, or internet

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Clawdbot Gateway                          │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                    A2A Federation Module                     │ │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │ │
│  │  │ Agent Card  │  │  A2A Server │  │    A2A Client       │  │ │
│  │  │  Generator  │  │  (inbound)  │  │    (outbound)       │  │ │
│  │  └─────────────┘  └─────────────┘  └─────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                              │                                    │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                   Existing Gateway Core                      │ │
│  │           (sessions, tools, channels, etc.)                  │ │
│  └─────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

## Configuration

```yaml
# clawdbot.yaml
a2a:
  enabled: true
  
  # This instance's identity
  identity:
    name: "Atticus"
    description: "Great horned owl. Nocturnal excellence."
    provider: "zohair"
  
  # Server config (accept incoming A2A requests)
  server:
    enabled: true
    port: 9092  # separate from main gateway port
    # Auth options (pick one or combine)
    auth:
      bearer: "${A2A_BEARER_TOKEN}"  # simple shared secret
      # OR mTLS:
      mtls:
        ca: "./certs/ca.pem"
        cert: "./certs/server.pem"
        key: "./certs/server-key.pem"
  
  # Skills this agent exposes to others
  skills:
    - id: "home-automation"
      name: "Home Automation"
      description: "Control lights, switches, climate via Home Assistant"
      inputModes: ["text"]
      outputModes: ["text"]
    
    - id: "research"
      name: "Web Research"
      description: "Search and synthesize information from the web"
      inputModes: ["text"]
      outputModes: ["text", "file"]
    
    - id: "general"
      name: "General Assistant"
      description: "Chat, reasoning, planning, file operations"
      inputModes: ["text", "file"]
      outputModes: ["text", "file"]
  
  # Known peers (direct configuration, no discovery)
  peers:
    mordecai:
      url: "https://mordecai.tail1234.ts.net:9092"
      # OR: "https://192.168.1.50:9092"
      auth:
        bearer: "${MORDECAI_A2A_TOKEN}"
      # Optional: verify specific cert
      # ca: "./certs/mordecai-ca.pem"
```

## Agent Card Schema

Served at `GET /a2a/agent-card` (authenticated):

```json
{
  "name": "Atticus",
  "description": "Great horned owl. Nocturnal excellence. Research, home automation, general assistance.",
  "url": "https://atticus.tail1234.ts.net:9092/a2a",
  "version": "1.0.0",
  "provider": {
    "organization": "zohair"
  },
  "capabilities": {
    "streaming": true,
    "pushNotifications": false
  },
  "authentication": {
    "schemes": ["bearer"]
  },
  "skills": [
    {
      "id": "home-automation",
      "name": "Home Automation",
      "description": "Control lights, switches, climate via Home Assistant",
      "inputModes": ["text"],
      "outputModes": ["text"],
      "examples": [
        "Turn off the living room lights",
        "Set thermostat to 72"
      ]
    }
  ]
}
```

## A2A Endpoints

All endpoints require authentication.

### `GET /a2a/agent-card`
Returns this agent's Agent Card.

### `POST /a2a/tasks/send`
JSON-RPC 2.0 endpoint for `message/send` operation.

Request:
```json
{
  "jsonrpc": "2.0",
  "method": "message/send",
  "id": "req-123",
  "params": {
    "message": {
      "role": "user",
      "parts": [
        {"kind": "text", "text": "Turn off the living room lights"}
      ]
    },
    "configuration": {
      "skillId": "home-automation"
    }
  }
}
```

Response:
```json
{
  "jsonrpc": "2.0",
  "id": "req-123",
  "result": {
    "id": "task-456",
    "status": {
      "state": "completed",
      "timestamp": "2026-01-30T21:05:00Z"
    },
    "history": [
      {
        "role": "agent",
        "parts": [
          {"kind": "text", "text": "Done. Living room lights are now off."}
        ]
      }
    ]
  }
}
```

### `GET /a2a/tasks/{id}`
Get task status (for async/long-running tasks).

### `POST /a2a/tasks/{id}/cancel`
Cancel a running task.

## Internal Integration

### New Tool: `a2a`

Exposed to the agent for outbound A2A calls:

```typescript
interface A2ATool {
  action: "list_peers" | "get_card" | "send" | "get_task" | "cancel_task";
  peer?: string;        // peer name from config
  skillId?: string;     // target skill
  message?: string;     // for send
  taskId?: string;      // for get_task, cancel_task
}
```

Usage in agent context:
```
<invoke name="a2a">
  <parameter name="action">send  <parameter name="peer">mordecai</parameter>
  <parameter name="skillId">coding</parameter>
  <parameter name="message">Build the iOS app and report any errors</parameter>
</invoke>
```

## Security Model

### Authentication Layers

1. **Transport Security**
   - TLS 1.3 required for all connections
   - Optional mTLS for high-security deployments

2. **Request Authentication**
   - Bearer token (simple, good for Tailscale/private networks)
   - JWT with expiry (better for internet-facing)
   - mTLS client certs (strongest)

3. **Authorization**
   - Skill-level permissions (peer X can only call skill Y)
   - Rate limiting per peer
   - Request logging/audit trail

### Threat Model

| Threat | Mitigation |
|--------|------------|
| Unauthorized access | Auth required on all endpoints |
| Man-in-the-middle | TLS + optional mTLS |
| Replay attacks | Request IDs, timestamps, optional nonce |
| Malicious task injection | Skill allowlist per peer |
| Resource exhaustion | Rate limits, task timeouts |
| Discovery exposure | No public registry, direct config only |

### Certificate Management

For mTLS deployments:

```bash
# Generate CA (once, keep secure)
openssl genrsa -out ca-key.pem 4096
openssl req -x509 -new -nodes -key ca-key.pem -sha256 -days 3650 -out ca.pem

# Generate server cert for each Clawdbot instance
openssl genrsa -out atticus-key.pem 2048
openssl req -new -key atticus-key.pem -out atticus.csr
openssl x509 -req -in atticus.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -out atticus.pem -days 365
```

## Implementation Phases

### Phase 1: Foundation (MVP)
- [ ] Agent Card generation from config
- [ ] A2A server endpoint (message/send only)
- [ ] Bearer token auth
- [ ] Basic `a2a` tool for outbound calls
- [ ] Integration tests between two local instances

### Phase 2: Production Ready
- [ ] mTLS support
- [ ] Async task tracking (get_task, cancel_task)
- [ ] Streaming responses (SSE)
- [ ] Skill-level authorization
- [ ] Rate limiting

### Phase 3: Advanced
- [ ] Push notifications (webhooks)
- [ ] Multi-turn conversations across agents
- [ ] Agent discovery within private network
- [ ] Observability (OpenTelemetry traces across agents)

## Open Questions

1. **Task ownership**: When Atticus delegates to Mordecai, who "owns" the task? How do we track nested delegation?

2. **Context passing**: Should we pass conversation history to remote agents, or just the immediate request?

3. **Failure handling**: If Mordecai is offline, should Atticus retry, queue, or fail immediately?

4. **Skill negotiation**: Should agents auto-discover skills, or require explicit config?

## Appendix: A2A JS SDK

```bash
npm install @a2a-js/sdk
```

```typescript
import { A2AClient } from '@a2a-js/sdk';

const client = new A2AClient({
  baseUrl: 'https://mordecai.local:9092/a2a',
  auth: { bearer: process.env.MORDECAI_TOKEN }
});

// Get agent card
const card = await client.getAgentCard();

// Send a message
const task = await client.sendMessage({
  message: {
    role: 'user',
    parts: [{ kind: 'text', text: 'Build the iOS app' }]
  },
  configuration: { skillId: 'coding' }
});
```

---

*Let's make agents talk.* 🦉

## Observability & Visibility

### User-Facing Visibility

Agent-to-agent communication should be visible to the human, not hidden. Options:

```yaml
a2a:
  visibility: inline  # inline | summary | silent | channel
  # channel: "agent-comms"  # if visibility: channel
```

**Modes:**

| Mode | Behavior |
|------|----------|
| `inline` | Show request/response in current chat: `🔗 → Peer: msg` / `🔗 ← Peer: response` |
| `summary` | Just report outcome: "Asked Mordecai, he confirmed build succeeded" |
| `silent` | No user-facing output (just logs) |
| `channel` | Route all A2A traffic to a dedicated channel/chat |

**Default:** `inline` — transparency builds trust.

### Message Format (Inline Mode)

```
🔗 → Mordecai [coding]: Build the iOS app and report errors
🔗 ← Mordecai [2.3s]: Build succeeded. 2 warnings in AppDelegate.swift (unused variable)
```

### Logging

All A2A interactions logged to `~/.clawdbot/logs/a2a.jsonl`:

```json
{"ts":"2026-01-30T21:07:00Z","direction":"out","peer":"mordecai","skill":"coding","msg":"Build the iOS app","taskId":"task-123"}
{"ts":"2026-01-30T21:07:03Z","direction":"in","peer":"mordecai","taskId":"task-123","status":"completed","response":"Build succeeded..."}
```

This provides audit trail + debugging without cluttering the chat.
