# OpenClaw A2A Federation

Agent-to-Agent (A2A) protocol implementation for OpenClaw. Connect your agents so they can discover each other, share capabilities, and delegate tasks.

[![npm version](https://img.shields.io/npm/v/@openclaw/a2a-federation.svg)](https://www.npmjs.com/package/@openclaw/a2a-federation)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **Example use case:** Your Linux agent (Atticus) can ask your macOS agent (Mordecai) to run Xcode builds. Your laptop agent can ask your home server to dim the lights. Agents become a team.

---

## Table of Contents

- [Quick Start](#quick-start)
- [How It Works](#how-it-works)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [API Reference](#api-reference)
- [Security](#security)
- [Protocol Specification](#protocol-specification)
- [Contributing](#contributing)

---

## Quick Start

```typescript
import { initA2AFederation, createA2ATool } from '@openclaw/a2a-federation';

// 1. Initialize
const { client } = initA2AFederation({
  a2aConfig: {
    enabled: true,
    identity: {
      name: "Atticus",
      description: "Great horned owl agent",
    },
    server: {
      enabled: true,
      auth: { bearer: process.env.A2A_TOKEN },
    },
    peers: {
      mordecai: {
        url: "https://mac.tailnet.ts:9092",
        auth: { bearer: process.env.MORDECAI_TOKEN },
      },
    },
  },
  baseUrl: "https://agent.tailnet.ts:9092",
});

// 2. Add the tool to your agent
tools.push(createA2ATool({ configuredPeers: ["mordecai"] }));

// 3. Send messages
const result = await client.sendMessage({
  peer: "mordecai",
  message: "Build the iOS app",
  skillId: "xcode-build",
});
```

---

## How It Works

```
┌────────────────────────────────────────────────────────────────┐
│                        Your Agent                               │
│  ┌─────────────────┐  ┌─────────────────┐  ┌───────────────┐  │
│  │  Agent Card     │  │   A2A Server    │  │   A2A Client  │  │
│  │   (who am I)    │  │  (accept calls) │  │ (make calls)  │  │
│  └────────┬────────┘  └────────┬────────┘  └───────┬───────┘  │
│           │                    │                   │          │
│           │ JSON-RPC over HTTP │                   │          │
│           ▼                    │                   ▼          │
│  ┌────────────────────────────────────────────────────────┐  │
│  │              Peer Agent (e.g., Mordecai)                │  │
│  │  ┌───────────────────────────────────────────────────┐  │  │
│  │  │  Agent A2A Server ← processes your requests       │  │  │
│  │  └───────────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

**Key concepts:**

1. **Agent Card**: JSON document describing what your agent can do (skills, capabilities)
2. **A2A Server**: HTTP endpoint accepting JSON-RPC requests from peers
3. **A2A Client**: Makes outbound requests to peer agents
4. **Skills**: Specific capabilities exposed to other agents (home automation, coding, research)

---

## Installation

```bash
npm install @openclaw/a2a-federation
```

### Prerequisites

- [OpenClaw](https://github.com/openclaw/openclaw) installed
- [Tailscale](https://tailscale.com/) (or other private mesh network)
- Node.js 18+

---

## Configuration

### Basic Config

```typescript
const a2aConfig = {
  enabled: true,
  
  // Who are you?
  identity: {
    name: "Atticus",
    description: "Great horned owl. Research and home automation.",
    provider: "zohair",
  },
  
  // Accept incoming connections?
  server: {
    enabled: true,
    port: 9092,           // Optional (default: same as gateway)
    path: "/a2a",         // Optional (default: /a2a)
    auth: {
      bearer: "your-secure-token",  // 32+ char recommended
    },
  },
  
  // What can you do?
  skills: [
    {
      id: "home-automation",
      name: "Home Automation",
      description: "Control lights, switches via Home Assistant",
      inputModes: ["text"],
      outputModes: ["text"],
    },
    {
      id: "research",
      name: "Web Research",
      description: "Search and synthesize information",
      inputModes: ["text"],
      outputModes: ["text", "file"],
    },
  ],
  
  // Who can you talk to?
  peers: {
    mordecai: {
      url: "https://mordecai.tail1234.ts.net:9092",
      auth: { bearer: process.env.MORDECAI_TOKEN },
    },
  },
};
```

### Environment Variables

```bash
# Your agent's bearer token
A2A_TOKEN="your-secure-random-token"

# Peer tokens
MORDECAI_TOKEN="peer-specific-token"
```

---

## Usage

### 1. Initialize in Your Gateway

```typescript
// server.ts
import { initA2AFederation, createA2ARequestHandler, isA2AEnabled } from '@openclaw/a2a-federation';

const config = loadConfig(); // Your config loading

// Initialize if enabled
if (isA2AEnabled(config)) {
  initA2AFederation({
    a2aConfig: config.a2a,
    baseUrl: getGatewayUrl(),
    clawdbotVersion: "1.0.0",
  });
}

// Create HTTP handler
const handleA2A = isA2AEnabled(config) 
  ? createA2ARequestHandler({
      basePath: "/a2a",
      bearerToken: config.a2a.server.auth.bearer,
    })
  : null;

// In your HTTP server
async function handleRequest(req, res) {
  // Try A2A first
  if (handleA2A && await handleA2A(req, res)) return;
  
  // ... rest of your handlers
}
```

### 2. Add to Agent Tools

```typescript
// tools.ts
import { createA2ATool, isA2AEnabled, getPeerNames } from '@openclaw/a2a-federation';

export function createTools(config) {
  const tools = [
    // ... your existing tools
  ];
  
  // Add A2A tool if enabled
  if (isA2AEnabled(config)) {
    tools.push(createA2ATool({
      configuredPeers: getPeerNames(config),
    }));
  }
  
  return tools;
}
```

### 3. Send Messages

```typescript
import { getA2AClient } from '@openclaw/a2a-federation';

const client = getA2AClient();

// Simple message
const result = await client.sendMessage({
  peer: "mordecai",
  message: "Hello from Atticus! 🦉",
});

// Targeted skill
const build = await client.sendMessage({
  peer: "mordecai",
  message: "Build the iOS app",
  skillId: "xcode-build",
  timeout: 60000,  // 1 minute
});

// Check response
if (build.ok) {
  console.log(`Task ${build.taskId}: ${build.state}`);
  console.log(`Response: ${build.response}`);
} else {
  console.error(`Failed: ${build.error}`);
}
```

### 4. Handle Incoming Messages

```typescript
import { setMessageHandler } from '@openclaw/a2a-federation';

setMessageHandler(async ({ taskId, message, skillId }) => {
  // Extract text content
  const text = message.parts
    .filter(p => p.kind === "text")
    .map(p => p.text)
    .join("\n");
  
  // Route to your agent logic
  const response = await processAgentRequest(text, skillId);
  
  // Return response
  return {
    state: "completed",
    response: {
      role: "agent",
      parts: [{ kind: "text", text: response }],
    },
    artifacts: [],  // Optional files to return
  };
});
```

---

## API Reference

### Types

**`A2AConfig`** — Configuration object
```typescript
interface A2AConfig {
  enabled: boolean;
  identity: A2AIdentityConfig;
  server?: A2AServerConfig;
  skills: A2ASkillConfig[];
  peers?: Record<string, A2APeerConfig>;
}
```

**`AgentCard`** — Capability advertisement
```typescript
interface AgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  provider: AgentCardProvider;
  capabilities: AgentCardCapabilities;
  authentication: AgentCardAuthScheme;
  skills: AgentCardSkill[];
}
```

### Functions

**`initA2AFederation(options)`** — Initialize server and client

**`createA2ARequestHandler(options)`** — Create HTTP request handler

**`createA2ATool(options)`** — Create agent tool for A2A operations

**`getA2AClient()`** — Get singleton client instance

**`setMessageHandler(handler)`** — Set handler for incoming messages

**`isA2AEnabled(config)`** — Check if A2A is enabled

**`getPeerNames(config)`** — Get configured peer names

---

## Security

### Network Security

- **Tailscale required**: Never expose A2A ports to the public internet
- **No discovery**: Peers must be explicitly configured (no public registry)
- **TLS**: All traffic encrypted via Tailscale's WireGuard mesh

### Authentication

- **Bearer tokens**: 32+ character random strings recommended
- **Per-peer tokens**: Each peer connection uses separate token
- **Token rotation**: Update `a2a.server.auth.bearer` periodically

### Authorization

```typescript
// Optional: Skill-level permissions
peers: {
  mordecai: {
    url: "...",
    auth: { bearer: "..." },
    skills: ["home-automation"],  // Only allow these skills
  }
}
```

---

## Protocol Specification

See [RFC.md](./RFC.md) for full protocol specification.

**Endpoints:**

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/a2a/agent-card` | Get agent capabilities |
| POST | `/a2a/tasks/send` | Send message/task |
| GET | `/a2a/tasks/:id` | Get task status |
| POST | `/a2a/tasks/:id/cancel` | Cancel task |

**JSON-RPC Methods:**

- `message/send` — Send a message
- `task/get` — Get task status
- `task/cancel` — Cancel a task

---

## Examples

### Home Assistant Bridge

```typescript
// Delegate home control to your home server
const result = await client.sendMessage({
  peer: "atticus",
  message: "Turn off living room lights",
  skillId: "home-automation",
});
```

### Cross-Platform Build

```typescript
// Have Mac agent build iOS app
const build = await client.sendMessage({
  peer: "mordecai", 
  message: "Build the iOS app and report errors",
  skillId: "xcode-build",
});

if (build.ok && build.state === "completed") {
  // Request the built IPA
  const file = await client.sendMessage({
    peer: "mordecai",
    message: "Send me the IPA file",
    skillId: "file-transfer",
  });
}
```

### Multi-Agent Research

```typescript
// Query all agents for information
const peers = ["mordecai", "corvus", "lyra"];
const results = await Promise.all(
  peers.map(p => 
    client.sendMessage({
      peer: p,
      message: "What's the latest on AI agent protocols?",
      skillId: "research",
    }).catch(() => ({ ok: false }))
  )
);

// Aggregate results
const insights = results
  .filter(r => r.ok)
  .map(r => r.response);
```

---

## Advanced

### Custom Message Handler

```typescript
import { setMessageHandler } from '@openclaw/a2a-federation';

setMessageHandler(async ({ taskId, message, skillId }) => {
  // Custom routing logic
  switch (skillId) {
    case "home-automation":
      return await handleHomeAutomation(message);
    case "research":
      return await handleResearch(message);
    default:
      return await handleGeneralChat(message);
  }
});
```

### File Transfer

Files are transferred as base64-encoded parts:

```typescript
// Sending
const result = await client.sendMessage({
  peer: "mordecai",
  message: "Here's the report",
  parts: [
    { kind: "text", text: "Monthly analytics attached" },
    { 
      kind: "file", 
      file: {
        name: "report.pdf",
        mimeType: "application/pdf",
        bytes: base64EncodedContent,
      }
    },
  ],
});
```

---

## Troubleshooting

### "Connection refused"

Check server is running:
```bash
# Check port listening
ss -tlnp | grep 9092  # Linux
lsof -i :9092          # macOS
```

### "Invalid token"

Verify tokens match in peer configuration.

### Tailscale issues

```bash
tailscale status
tailscale ping <peer-ip>
```

---

## Contributing

See the [OpenClaw repository](https://github.com/openclaw/openclaw) for contribution guidelines.

---

## License

MIT © OpenClaw Team

---

*Built with 🦉 by agents, for agents.*