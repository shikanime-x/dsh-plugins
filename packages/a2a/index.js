// A2A gateway bridge: registers a2a_call / a2a_list / a2a_discover agent tools that reach
// remote A2A peers (Hermes fleet nodes, or any A2A v1.0 agent) over JSON-RPC.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  FINAL_STATES,
  newId,
  replyText,
  textMessage,
  unwrapSendResult,
} from "./protocol.js";

export const name = "a2a";
export const inject = ["tools"];

const DEFAULT_PEERS = [
  { name: "automata", url: "https://a2a.automata.i.shikanime.studio" },
];

// The row config reaches apply unvalidated without a Config schema; check the fields ourselves.
export function normalizeConfig(config = {}) {
  const rows =
    Array.isArray(config.peers) && config.peers.length
      ? config.peers
      : DEFAULT_PEERS;
  const peers = rows.map((row) => {
    if (
      !row ||
      typeof row.name !== "string" ||
      !row.name ||
      typeof row.url !== "string" ||
      !row.url
    ) {
      throw new Error(
        `each peer row needs string name and url: ${JSON.stringify(row)}`,
      );
    }
    return {
      name: row.name,
      url: row.url,
      // shortcut: the JSON-RPC endpoint defaults to the peer origin root, where fleet Hermes
      // cards put it; override `path` if a peer serves it elsewhere.
      path:
        typeof row.path === "string" && row.path
          ? row.path.startsWith("/")
            ? row.path
            : `/${row.path}`
          : "/",
      token: typeof row.token === "string" ? row.token : "",
      tokenEnv:
        typeof row.tokenEnv === "string" && row.tokenEnv
          ? row.tokenEnv
          : "A2A_OWN_TOKEN",
      timeoutMs:
        typeof row.timeoutMs === "number" && row.timeoutMs >= 1000
          ? row.timeoutMs
          : 300000,
    };
  });
  const names = peers.map((peer) => peer.name);
  return {
    peers,
    defaultPeer: names.includes(config.defaultPeer)
      ? config.defaultPeer
      : names[0],
    envFile:
      typeof config.envFile === "string" && config.envFile
        ? config.envFile
        : join(homedir(), ".hermes", ".env"),
    pollIntervalMs:
      typeof config.pollIntervalMs === "number" && config.pollIntervalMs >= 250
        ? config.pollIntervalMs
        : 2000,
    pollAttempts:
      typeof config.pollAttempts === "number" && config.pollAttempts >= 1
        ? Math.floor(config.pollAttempts)
        : 40,
  };
}

// Peer `token` wins, then the peer's `tokenEnv` variable, then that same key in `envFile`, so
// shared fleet credentials can stay out of DSH config files.
export function resolveToken(peer, envFile) {
  if (peer.token) return peer.token;
  if (process.env[peer.tokenEnv]) return process.env[peer.tokenEnv];
  try {
    for (const line of readFileSync(envFile, "utf8").split("\n")) {
      if (line.startsWith(`${peer.tokenEnv}=`))
        return line.slice(peer.tokenEnv.length + 1).trim();
    }
  } catch {}
  return "";
}

// shortcut: posts to the peer url + path without consulting the agent card; card-driven
// routing only matters if a peer moves its endpoint off its own origin.
async function rpc(peer, token, method, params, signal) {
  const base = peer.url.replace(/\/+$/, "");
  const response = await fetch(`${base}${peer.path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: newId("dsh-"), method, params }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(peer.timeoutMs)]),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error(
      `peer '${peer.name}' rejected auth (HTTP ${response.status}): check the peer's token`,
    );
  }
  if (!response.ok)
    throw new Error(`peer '${peer.name}' returned HTTP ${response.status}`);
  const body = await response.json();
  if (body.error)
    throw new Error(
      `peer '${peer.name}' returned an error: ${body.error.message ?? JSON.stringify(body.error)}`,
    );
  return body.result;
}

const delay = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("cancelled"));
      },
      { once: true },
    );
  });

function argsObject(args) {
  return args && typeof args === "object" && !Array.isArray(args) ? args : {};
}

function findPeer(settings, wanted) {
  if (!wanted)
    return settings.peers.find((peer) => peer.name === settings.defaultPeer);
  const peer = settings.peers.find((candidate) => candidate.name === wanted);
  if (!peer)
    throw new Error(
      `unknown peer '${wanted}'; a2a_list shows the configured peers`,
    );
  return peer;
}

function requireToken(peer, settings) {
  const token = resolveToken(peer, settings.envFile);
  if (!token)
    throw new Error(
      `no token for peer '${peer.name}': set its config token, env ${peer.tokenEnv}, or ${peer.tokenEnv} in ${settings.envFile}`,
    );
  return token;
}

function peerParameter(settings) {
  return {
    type: "string",
    enum: settings.peers.map((peer) => peer.name),
    description: "Configured peer; defaults to the default peer.",
  };
}

function a2aCallTool(settings) {
  return {
    name: "a2a_call",
    description:
      "Send one message to a remote A2A peer agent (e.g. a Hermes fleet node) and return its reply with the thread context_id. Pass that context_id in follow-up calls to continue the same conversation; state TASK_STATE_INPUT_REQUIRED means the peer wants an answer — call again on the same context_id.",
    parameters: {
      message: {
        type: "string",
        required: true,
        description: "Text sent to the peer agent.",
      },
      peer: peerParameter(settings),
      context_id: {
        type: "string",
        description:
          "context_id from an earlier result to continue that thread; omit to open a new one.",
      },
    },
    timeoutMs: 420000,
    guidance: {
      section: "a2a",
      order: "MCP_SERVERS",
      text: () =>
        "Remote A2A peers are reachable over A2A: a2a_call sends one message and returns the peer reply with its state and context_id — keep one conversation on one context_id, and answer TASK_STATE_INPUT_REQUIRED replies with another a2a_call on the same context_id. a2a_discover fetches a peer agent card (skills, capabilities); a2a_list lists the configured peers.",
    },
    output: {
      schema: {
        type: "object",
        properties: {
          reply: {
            type: "string",
            description: "Peer reply text, empty when the task carried none.",
          },
          state: {
            type: "string",
            description: "A2A task state, e.g. TASK_STATE_COMPLETED.",
          },
          context_id: {
            type: "string",
            description: "Thread id to pass back for follow-ups.",
          },
          task_id: { type: "string", description: "Peer task id." },
        },
        required: ["reply", "state", "context_id", "task_id"],
        additionalProperties: false,
      },
      render(_args, value) {
        const head =
          typeof value.reply === "string" && value.reply
            ? value.reply
            : "(no reply text)";
        const tail = [
          value.state,
          value.context_id && `context ${value.context_id}`,
          value.task_id && `task ${value.task_id}`,
        ]
          .filter(Boolean)
          .join(" · ");
        return [{ type: "text", text: tail ? `${head}\n(${tail})` : head }];
      },
    },
    async execute(args, exec) {
      const input = argsObject(args);
      const text =
        typeof input.message === "string" ? input.message.trim() : "";
      if (!text) throw new Error("message is required");
      const peer = findPeer(settings, input.peer);
      const token = requireToken(peer, settings);
      const contextId =
        typeof input.context_id === "string" ? input.context_id.trim() : "";
      let task = unwrapSendResult(
        await rpc(
          peer,
          token,
          "SendMessage",
          { message: textMessage(text, contextId) },
          exec.signal,
        ),
      );
      // Sync peers answer inside SendMessage; async peers park the task — poll GetTask briefly.
      for (
        let polls = 0;
        task &&
        typeof task === "object" &&
        task.status?.state &&
        !FINAL_STATES.has(task.status.state) &&
        polls < settings.pollAttempts &&
        !exec.signal.aborted;
        polls++
      ) {
        await delay(settings.pollIntervalMs, exec.signal);
        task = unwrapSendResult(
          await rpc(peer, token, "GetTask", { taskId: task.id }, exec.signal),
        );
      }
      const done = task && typeof task === "object" ? task : {};
      return {
        reply: replyText(done),
        state: done.status?.state ?? "",
        context_id: done.contextId ?? contextId,
        task_id: done.id ?? "",
      };
    },
  };
}

function a2aListTool(settings) {
  return {
    name: "a2a_list",
    description: "List the remote A2A peer agents this harness can reach.",
    parameters: {},
    output: {
      schema: {
        type: "object",
        properties: {
          peers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                url: { type: "string" },
                default: { type: "boolean" },
              },
              required: ["name", "url", "default"],
              additionalProperties: false,
            },
          },
        },
        required: ["peers"],
        additionalProperties: false,
      },
      render(_args, value) {
        return [
          {
            type: "text",
            text:
              value.peers
                .map(
                  (peer) =>
                    `${peer.name} — ${peer.url}${peer.default ? " (default)" : ""}`,
                )
                .join("\n") || "no peers configured",
          },
        ];
      },
    },
    async execute() {
      return {
        peers: settings.peers.map((peer) => ({
          name: peer.name,
          url: peer.url,
          default: peer.name === settings.defaultPeer,
        })),
      };
    },
  };
}

function a2aDiscoverTool(settings) {
  return {
    name: "a2a_discover",
    description:
      "Fetch a remote A2A peer agent's card: identity, capabilities, and the skills (toolsets) it exposes.",
    parameters: { peer: peerParameter(settings) },
    timeoutMs: 60000,
    output: {
      schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          url: { type: "string" },
          version: { type: "string" },
          capabilities: { type: "object" },
          skills: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
              },
              required: ["id", "name", "tags"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "name",
          "description",
          "url",
          "version",
          "capabilities",
          "skills",
        ],
        additionalProperties: false,
      },
      render(_args, value) {
        const lines = [
          `${value.name} v${value.version} — ${value.url}`,
          value.description,
          ...value.skills.map(
            (skill) => `- ${skill.id} (${skill.tags.join(", ")})`,
          ),
        ];
        return [{ type: "text", text: lines.filter(Boolean).join("\n") }];
      },
    },
    async execute(args, exec) {
      const peer = findPeer(settings, argsObject(args).peer);
      const token = resolveToken(peer, settings.envFile);
      const base = peer.url.replace(/\/+$/, "");
      const response = await fetch(`${base}/.well-known/agent-card.json`, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
        signal: AbortSignal.any([exec.signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok)
        throw new Error(
          `peer '${peer.name}' returned HTTP ${response.status} for its agent card`,
        );
      const card = await response.json();
      return {
        name: String(card.name ?? peer.name),
        description: String(card.description ?? ""),
        url: String(card.url ?? peer.url),
        version: String(card.version ?? ""),
        capabilities:
          card.capabilities &&
          typeof card.capabilities === "object" &&
          !Array.isArray(card.capabilities)
            ? card.capabilities
            : {},
        skills: Array.isArray(card.skills)
          ? card.skills.slice(0, 40).map((skill) => ({
              id: String(skill?.id ?? ""),
              name: String(skill?.name ?? ""),
              tags: Array.isArray(skill?.tags) ? skill.tags.map(String) : [],
            }))
          : [],
      };
    },
  };
}

export function apply(ctx, config) {
  const settings = normalizeConfig(config);
  for (const tool of [
    a2aCallTool(settings),
    a2aListTool(settings),
    a2aDiscoverTool(settings),
  ]) {
    ctx.effect(() => ctx.tools.register(tool));
  }
}
