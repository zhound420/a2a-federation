/**
 * A2A Agent Card Generator
 * 
 * Generates an A2A-compliant Agent Card from Clawdbot configuration.
 */

import type {
  AgentCard,
  AgentCardSkill,
  A2AConfig,
  A2ASkillConfig,
} from "../shared/types.js";

// Default skills when none are configured
const DEFAULT_SKILLS: AgentCardSkill[] = [
  {
    id: "general",
    name: "General Assistant",
    description: "Chat, reasoning, planning, and general assistance",
    inputModes: ["text"],
    outputModes: ["text"],
    tags: ["general", "chat", "reasoning"],
  },
];

/**
 * Convert A2A skill config to Agent Card skill format
 */
function toAgentCardSkill(skill: A2ASkillConfig): AgentCardSkill {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    inputModes: skill.inputModes ?? ["text"],
    outputModes: skill.outputModes ?? ["text"],
    examples: skill.examples,
    tags: skill.tags,
  };
}

export interface GenerateAgentCardOptions {
  /** A2A configuration from clawdbot.yaml */
  a2aConfig: A2AConfig;
  
  /** Base URL where this agent is accessible (e.g., https://atticus.tail123.ts.net:9092) */
  baseUrl: string;
  
  /** Clawdbot version */
  clawdbotVersion?: string;
}

/**
 * Generate an A2A-compliant Agent Card from configuration
 */
export function generateAgentCard(options: GenerateAgentCardOptions): AgentCard {
  const { a2aConfig, baseUrl, clawdbotVersion } = options;
  const { identity, skills } = a2aConfig;

  // Build skills list
  const cardSkills: AgentCardSkill[] =
    skills && skills.length > 0
      ? skills.map(toAgentCardSkill)
      : DEFAULT_SKILLS;

  // Determine authentication schemes from config
  const authSchemes: Array<"bearer" | "basic" | "apiKey"> = [];
  if (a2aConfig.server?.auth?.bearer) {
    authSchemes.push("bearer");
  }
  if (a2aConfig.server?.auth?.mtls) {
    // mTLS doesn't add a scheme, it's transport-level
  }
  // Default to bearer if nothing configured (we'll require it anyway)
  if (authSchemes.length === 0) {
    authSchemes.push("bearer");
  }

  // Clean URL (remove trailing slash)
  const cleanBaseUrl = baseUrl.replace(/\/+$/, "");
  const a2aPath = a2aConfig.server?.path ?? "/a2a";
  const agentUrl = `${cleanBaseUrl}${a2aPath}`;

  const card: AgentCard = {
    name: identity.name,
    description: identity.description ?? `${identity.name} - A Clawdbot agent`,
    url: agentUrl,
    version: "1.0.0",
    provider: {
      organization: identity.provider ?? "clawdbot",
    },
    capabilities: {
      streaming: false, // Phase 2
      pushNotifications: false, // Phase 3
      stateTransitionHistory: true,
    },
    authentication: {
      schemes: authSchemes,
    },
    skills: cardSkills,
  };

  if (clawdbotVersion) {
    card.clawdbotVersion = clawdbotVersion;
  }

  return card;
}

/**
 * Validate an Agent Card has required fields
 */
export function validateAgentCard(card: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!card || typeof card !== "object") {
    return { valid: false, errors: ["Agent card must be an object"] };
  }

  const c = card as Record<string, unknown>;

  if (typeof c.name !== "string" || !c.name.trim()) {
    errors.push("name is required");
  }

  if (typeof c.url !== "string" || !c.url.trim()) {
    errors.push("url is required");
  }

  if (typeof c.version !== "string" || !c.version.trim()) {
    errors.push("version is required");
  }

  if (!c.capabilities || typeof c.capabilities !== "object") {
    errors.push("capabilities is required");
  }

  if (!c.authentication || typeof c.authentication !== "object") {
    errors.push("authentication is required");
  } else {
    const auth = c.authentication as Record<string, unknown>;
    if (!Array.isArray(auth.schemes) || auth.schemes.length === 0) {
      errors.push("authentication.schemes must be a non-empty array");
    }
  }

  if (!Array.isArray(c.skills)) {
    errors.push("skills must be an array");
  } else {
    for (let i = 0; i < c.skills.length; i++) {
      const skill = c.skills[i] as Record<string, unknown>;
      if (typeof skill.id !== "string" || !skill.id.trim()) {
        errors.push(`skills[${i}].id is required`);
      }
      if (typeof skill.name !== "string" || !skill.name.trim()) {
        errors.push(`skills[${i}].name is required`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Find a skill by ID in the agent card
 */
export function findSkill(card: AgentCard, skillId: string): AgentCardSkill | undefined {
  return card.skills.find((s) => s.id === skillId);
}
