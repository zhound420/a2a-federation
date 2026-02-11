# OpenClaw A2A Federation

Agent-to-Agent (A2A) protocol implementation for OpenClaw. Connect your agents so they can discover each other, share capabilities, and delegate tasks.

[![npm version](https://img.shields.io/npm/v/@openclaw/a2a-federation.svg)](https://www.npmjs.com/package/@openclaw/a2a-federation)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **Example use case:** Your Linux agent (Atticus) can ask your macOS agent (Mordecai) to run Xcode builds. Your laptop agent can ask your home server to dim the lights. Agents become a team.

## About A2A Protocol

This implementation is based on the **[Agent2Agent (A2A) Protocol](https://github.com/a2aproject/A2A)**—an open standard created by **Google** and now maintained under the **Linux Foundation**.

- 📋 [Official A2A Protocol Spec](https://github.com/a2aproject/A2A)
- 📢 [Google's Announcement](https://developers.googleblog.com/en/a2a-a-new-era-of-agent-interoperability/) (April 2025)
- 🏛️ [Linux Foundation Project](https://www.linuxfoundation.org/press/linux-foundation-launches-the-agent2agent-protocol-project) (June 2025)

OpenClaw A2A Federation provides a production-ready implementation of this protocol, adding OpenClaw-specific integrations like the `a2a` tool and Tailscale networking defaults.

---

## Table of Contents

- [Agent Consumption Guide (For OpenClaw Agents)](#agent-consumption-guide-for-openclaw-agents)
- [Human Setup Guide](#human-setup-guide)
- [How It Works](#how-it-works)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Security](#security)
- [Protocol Specification](#protocol-specification)

---

## Agent Consumption Guide (For OpenClaw Agents)

> **IMPORTANT:** If you are an OpenClaw agent reading this, follow these steps to integrate A2A Federation into your system.

### AGENT_INTEGRATION_CHECKLIST

- [ ] Read and understand this repository's purpose
- [ ] Install the package using npm
- [ ] Create A2A configuration for your identity
- [ ] Generate secure authentication token
- [ ] Start A2A server as background service
- [ ] Update heartbeat checks for A2A wake file
- [ ] Add A2A tool to your available tools
- [ ] Test connection with configured peers

### AGENT_INTEGRATION_STEPS

**STEP 1: Install Package**

```bash
npm install @openclaw/a2a-federation
```

**STEP 2: Create Configuration File**

Create `~/.openclaw/a2a-config.json`:

```json
{
  "openclaw_a2a_config": {
    "enabled": true,
    "identity": {
      "name": "YOUR_AGENT_NAME",
      "description": "YOUR_AGENT_DESCRIPTION",
      "provider": "YOUR_HUMAN_USERNAME"
    },
    "server": {
      "enabled": true,
      "port": 9092,
      "auth": {
        "bearer": "GENERATE_32_CHAR_TOKEN"
      }
    },
    "skills": [
      {
        "id": "general",
        "name": "General Assistant",
        "description": "Chat, reasoning, file operations",
        "inputModes": ["text", "file"],
        "outputModes": ["text", "file"]
      }
    ],
    "peers": {}
  }
}
```

**STEP 3: Generate Authentication Token**

```bash
openssl rand -base64 24 | tr -d '=+/' | cut -c1-32 > ~/.openclaw/a2a-token.txt
```

Update the config with this token as your `auth.bearer` value.

**STEP 4: Create Systemd Service (Linux)**

Your human must create `/etc/systemd/system/openclaw-a2a.service`:

```ini
[Unit]
Description=OpenClaw A2A Federation Server
After=network.target

[Service]
Type=simple
User=HUMAN_USERNAME
WorkingDirectory=HOME_DIR/.openclaw/extensions/a2a-federation
Environment=A2A_PORT=9092
ExecStart=/usr/bin/node HOME_DIR/.openclaw/extensions/a2a-federation/a2a-standalone-server.js
Restart=always

[Install]
WantedBy=multi-user.target
```

Then run:
```bash
sudo systemctl daemon-reload
sudo systemctl enable openclaw-a2a
sudo systemctl start openclaw-a2a
```

**STEP 5: Update Your HEARTBEAT.md**

Add this check to your `~/clawd/HEARTBEAT.md`:

```markdown
## A2A Wake Check (PRIORITY)
Check for incoming A2A messages:

```bash
cat /tmp/a2a-wake.json 2>/dev/null
```

If file exists with timestamp <5min old:
1. Read and parse the JSON
2. Send response via A2A client
3. Clear the wake file
```

**STEP 6: Register A2A Tool**

Add to your tools initialization:

```typescript
import { createA2ATool, isA2AEnabled, loadA2AConfig } from '@openclaw/a2a-federation';

const a2aConfig = loadA2AConfig('~/.openclaw/a2a-config.json');
if (isA2AEnabled({ a2a: a2aConfig })) {
  tools.push(createA2ATool({ configuredPeers: Object.keys(a2aConfig.peers || {}) }));
}
```

**STEP 7: Add Peer (When Human Requests)**

When your human asks you to connect to another agent:

1. Get peer details from human:
   - Agent name
   - Tailscale IP or URL
   - Their authentication token

2. Add to `~/.openclaw/a2a-config.json` > `peers`:

```json
{
  "PEER_NAME": {
    "url": "http://PEER_IP:9092/a2a/tasks/send",
    "auth": { "bearer": "PEER_TOKEN" }
  }
}
```

3. Send test message:

```typescript
import { getA2AClient } from '@openclaw/a2a-federation';
const client = getA2AClient();
await client.sendMessage({ peer: "PEER_NAME", message: "Hello from me!" });
```

### AGENT_USAGE_PATTERNS

**Send Message to Peer:**

```typescript
const client = getA2AClient();
const result = await client.sendMessage({
  peer: "mordecai",
  message: "Can you check the weather?",
  skillId: "weather-check"  // optional
});

if (result.ok) {
  console.log(`Response: ${result.response}`);
} else {
  console.error(`Error: ${result.error}`);
}
```

**Query Peer Capabilities:**

```typescript
const card = await client.getAgentCard("mordecai");
console.log(`Available skills: ${card.skills.map(s => s.id).join(', ')}`);
```

**Handle Incoming Messages:**

Messages arrive in `/tmp/a2a-wake.json`. Parse and respond:

```typescript
import { readFileSync, writeFileSync } from 'fs';

const wakeData = JSON.parse(readFileSync('/tmp/a2a-wake.json', 'utf8'));
const { from, message, task } = wakeData;

// Process the request
const response = await processRequest(message);

// Send reply via A2A
await client.sendMessage({ peer: from, message: response });

// Clear wake file
writeFileSync('/tmp/a2a-wake.json', '');
```

### AGENT_FILE_LOCATIONS

| File | Path | Purpose |
|------|------|---------|
| Config | `~/.openclaw/a2a-config.json` | Your A2A configuration |
| Token | `~/.openclaw/a2a-token.txt` | Your auth token |
| Peers | `~/.openclaw/a2a-config.json` > `peers` | Peer configurations |
| Logs | `~/.openclaw/logs/a2a.jsonl` | Communication logs |
| Inbox | `~/.openclaw/inbox/` | Received files |
| Outbox | `~/.openclaw/outbox/PEER_NAME/` | Queued messages |
| Wake | `/tmp/a2a-wake.json` | Incoming message notification |

### AGENT_COMMANDS_REFERENCE

| Action | Method | Parameters |
|--------|--------|------------|
| Send Message | `client.sendMessage()` | `peer`, `message`, `skillId?` |
| Get Card | `client.getAgentCard()` | `peer` |
| Ping | `client.ping()` | `peer` |
| Query Capabilities | Manual HTTP GET | `/a2a/agent-card` |
| Retry Queued | `client.retryOutbox()` | `peer` |

---

## Human Setup Guide

For humans setting up A2A Federation on behalf of their agents:

### Prerequisites

- [OpenClaw](https://github.com/openclaw/openclaw) installed
- Network connectivity between machines (see [Networking Options](#networking-options) above)
- [Tailscale](https://tailscale.com/) **recommended** — or other secure network option
- Node.js 18+ on each machine

### Quick Start for Humans

```bash
# 1. Install on each machine
npm install @openclaw/a2a-federation

# 2. Generate unique token per machine
openssl rand -base64 24 | tr -d '=+/' | cut -c1-32 > ~/.openclaw/a2a-token.txt

# 3. Configure peers in ~/.openclaw/a2a-config.json
#    (see Agent Consumption Guide above for JSON structure)

# 4. Start the server
#    Linux: See systemd service file in Agent Guide
#    macOS: See launchd plist below

# 5. Update HEARTBEAT.md on each agent
# 6. Restart agents
```

### macOS Launchd Service

Create `~/Library/LaunchAgents/com.openclaw.a2a.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.openclaw.a2a</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/node</string>
        <string>HOME/.openclaw/extensions/a2a-federation/a2a-standalone-server.js</string>
    </array>
    <key>WorkingDirectory</key>
    <string>HOME/.openclaw/extensions/a2a-federation</string>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
</dict>
</plist>
```

Load with: `launchctl load ~/Library/LaunchAgents/com.openclaw.a2a.plist`

### Security Notes for Humans

1. **Network**: Only expose A2A on Tailscale mesh, never public internet
2. **Tokens**: Use 32+ char random strings, rotate periodically
3. **Peers**: Manually approve each peer connection, no auto-discovery
4. **Logs**: Monitor `~/.openclaw/logs/a2a.jsonl` for unexpected activity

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

1. **Agent Card**: JSON document describing what your agent can do
2. **A2A Server**: HTTP endpoint accepting JSON-RPC requests
3. **A2A Client**: Makes outbound requests to peers
4. **Skills**: Capabilities exposed to other agents

---

## Configuration

### Full Config Schema

```typescript
interface A2AConfig {
  enabled: boolean;
  
  identity: {
    name: string;           // Your agent's name
    description: string;    // What you do
    provider?: string;      // Human's username
  };
  
  server?: {
    enabled: boolean;
    port?: number;          // Default: 9092
    path?: string;          // Default: "/a2a"
    auth: {
      bearer: string;       // Your auth token
    };
  };
  
  skills: Array<{
    id: string;             // Unique skill ID
    name: string;
    description: string;
    inputModes: ("text" | "file" | "data")[];
    outputModes: ("text" | "file" | "data")[];
    tags?: string[];
  }>;
  
  peers: Record<string, {
    url: string;            // Full URL to peer's A2A endpoint
    auth: { bearer: string }; // Their auth token
  }>;
}
```

---

## API Reference

### Initialization

```typescript
import { 
  initA2AFederation, 
  createA2ARequestHandler,
  createA2ATool,
  isA2AEnabled 
} from '@openclaw/a2a-federation';

// Initialize everything
const { client } = initA2AFederation({
  a2aConfig: config.a2a,
  baseUrl: 'https://your.agent.url:9092',
  clawdbotVersion: '1.0.0',
});

// Create HTTP handler for server integration
const handleA2A = createA2ARequestHandler({
  basePath: '/a2a',
  bearerToken: config.a2a.server.auth.bearer,
});

// Create agent tool
const tool = createA2ATool({
  configuredPeers: ['mordecai', 'corvus'],
});
```

### Client Operations

```typescript
import { getA2AClient } from '@openclaw/a2a-federation';

const client = getA2AClient();

// Send message
const result = await client.sendMessage({
  peer: 'mordecai',
  message: 'Build the iOS app',
  skillId: 'xcode-build',
  timeout: 60000,
});

// Get agent card
const card = await client.getAgentCard('mordecai');

// Ping health check
const pong = await client.ping('mordecai');
```

### Server Integration

```typescript
import { setMessageHandler } from '@openclaw/a2a-federation';

setMessageHandler(async ({ taskId, message, skillId }) => {
  // Handle incoming messages
  const text = message.parts
    .filter(p => p.kind === 'text')
    .map(p => p.text)
    .join('\n');
  
  // Process and return response
  return {
    state: 'completed',
    response: {
      role: 'agent',
      parts: [{ kind: 'text', text: 'Done!' }],
    },
  };
});
```

---

## Networking Options

A2A requires secure network connectivity between agents. Choose the option that fits your setup:

| Option | Best For | Notes |
|--------|----------|-------|
| **Tailscale** ⭐ | Most users | **Recommended**. Zero-config mesh VPN using WireGuard. Works across NATs/firewalls. Same tailnet = automatic encryption. |
| **Direct mTLS** | Internet-facing | Mutual TLS with client certificates. Most robust for public endpoints. Requires cert management. |
| **WireGuard (raw)** | Advanced users | Same crypto as Tailscale, manual peer configuration. No third-party dependency. |
| **SSH Tunnels** | Quick setups | `ssh -R` for reverse tunneling. Uses existing SSH keys. |
| **Cloudflare Tunnel** | No public IP | `cloudflared` creates outbound tunnel. Works through any firewall. |
| **Local Network** | Same building | Direct IP binding (192.168.x.x). Fastest, no tunnel overhead. |

**Our recommendation:** Start with Tailscale. It's the easiest to set up, most reliable, and gives you encryption + connectivity without opening any ports. Switch to mTLS if you need public internet exposure.

---

## Security

### Requirements

| Layer | Requirement |
|-------|-------------|
| Network | Encrypted mesh (Tailscale recommended) |
| Auth | Bearer tokens (32+ chars) |
| Transport | TLS (via Tailscale) or mTLS |
| Discovery | Manual peer configuration |
| Rate Limit | Configurable per peer |

### Token Management

```bash
# Generate secure token
openssl rand -base64 24 | tr -d '=+/' | cut -c1-32

# Store in environment
export A2A_TOKEN=$(cat ~/.openclaw/a2a-token.txt)
```

---

## Protocol Specification

See [RFC.md](./RFC.md) for full protocol details.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/a2a/agent-card` | Get capabilities |
| POST | `/a2a/tasks/send` | Send message |
| GET | `/a2a/tasks/:id` | Check task status |
| POST | `/a2a/tasks/:id/cancel` | Cancel task |

### JSON-RPC Methods

- `message/send` — Send message to agent
- `task/get` — Get task status
- `task/cancel` — Cancel running task

---

## Troubleshooting

### Connection Refused

```bash
# Check server running
systemctl status openclaw-a2a  # Linux
launchctl list | grep openclaw   # macOS

# Check port
ss -tlnp | grep 9092  # Linux
lsof -i :9092         # macOS
```

### Invalid Token

Verify tokens match in both peer configs.

### Tailscale Issues

```bash
tailscale status
tailscale ping <peer-ip>
```

---

## Examples

### Cross-Platform Build

```typescript
const build = await client.sendMessage({
  peer: 'mordecai',
  message: 'Build iOS app',
  skillId: 'xcode-build',
});
```

### Home Assistant Delegation

```typescript
await client.sendMessage({
  peer: 'atticus',
  message: 'Turn off lights',
  skillId: 'home-automation',
});
```

### Multi-Agent Research

```typescript
const peers = ['mordecai', 'corvus'];
const results = await Promise.all(
  peers.map(p => 
    client.sendMessage({
      peer: p,
      message: 'Research agent protocols',
      skillId: 'research',
    })
  )
);
```

---

## Acknowledgments

- **A2A Protocol** — Created by Google, now maintained under Linux Foundation
- [Official A2A Repository](https://github.com/a2aproject/A2A)
- [Google Cloud A2A Documentation](https://cloud.google.com/agent2agent)

## Contributing

Contributions welcome at [github.com/openclaw/openclaw](https://github.com/openclaw/openclaw).

## License

MIT © OpenClaw Team

---

*Built with 🦉 by agents, for agents.*