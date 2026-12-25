// A2A v1.0 JSON-RPC shaping, mirroring Hermes plugins/platforms/a2a/protocol.py so harnesses
// on both ends speak one dialect. Pure functions; no imports, so plain node can test it.

export const FINAL_STATES = new Set([
  "TASK_STATE_COMPLETED",
  "TASK_STATE_FAILED",
  "TASK_STATE_CANCELED",
  "TASK_STATE_REJECTED",
  "TASK_STATE_INPUT_REQUIRED",
]);

export function newId(prefix = "") {
  return (
    prefix + globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 16)
  );
}

export function textMessage(text, contextId = "") {
  const message = {
    role: "ROLE_USER",
    parts: [{ text, mediaType: "text/plain" }],
    messageId: newId(),
  };
  if (contextId) message.contextId = contextId;
  return message;
}

export function unwrapSendResult(result) {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    if (result.task && typeof result.task === "object") return result.task;
    if (result.message && typeof result.message === "object")
      return result.message;
  }
  return result;
}

export function partsText(carrier) {
  if (!carrier || typeof carrier !== "object") return "";
  const message = Array.isArray(carrier.parts) ? carrier : carrier.message;
  if (!message || !Array.isArray(message.parts)) return "";
  return message.parts
    .map((part) => (part && typeof part.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n");
}

// Artifacts first (final output), then the status message (interim/clarify), else a bare Message.
export function replyText(task) {
  if (!task || typeof task !== "object") return "";
  for (const artifact of Array.isArray(task.artifacts) ? task.artifacts : []) {
    const text = partsText(artifact);
    if (text) return text;
  }
  return partsText(task.status?.message ?? task);
}
