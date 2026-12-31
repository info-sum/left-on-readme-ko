// src/cli/main.ts
import { isMainThread } from "node:worker_threads";

// src/logs/folders.ts
import { homedir } from "node:os";
import { join } from "node:path";

// src/shared/agents.ts
var INFO = {
  claude: {
    name: "Claude Code",
    rulesFile: "CLAUDE.md",
    resume: "claude --resume ",
    home: ".claude",
    variable: "CLAUDE_CONFIG_DIR",
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: true,
    hasLoadingLine: true,
    cleanup: { days: 30, setting: '"cleanupPeriodDays": 365' }
  },
  codex: {
    name: "Codex",
    rulesFile: "AGENTS.md",
    resume: "codex resume ",
    home: ".codex",
    variable: "CODEX_HOME",
    logsRefusals: false,
    logsForgetting: true,
    logsSkills: true,
    hasLoadingLine: false
  },
  opencode: {
    name: "OpenCode",
    resume: "opencode --session ",
    home: ".local/share/opencode",
    variable: "XDG_DATA_HOME",
    inside: "opencode",
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false
  },
  gemini: {
    name: "Gemini CLI",
    resume: "gemini --resume ",
    home: ".gemini",
    variable: "GEMINI_CLI_HOME",
    inside: ".gemini",
    logsRefusals: true,
    logsForgetting: false,
    logsSkills: false,
    hasLoadingLine: false,
    cleanup: { days: 30, setting: '"general": { "sessionRetention": { "maxAge": "365d" } }' },
    fightsNote: "Older versions of Gemini CLI save a refusal and a stop in the same way, so we count both as stops."
  },
  copilot: {
    name: "Copilot CLI",
    resume: "copilot --resume=",
    home: ".copilot",
    variable: "COPILOT_HOME",
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false
  },
  grok: {
    name: "Grok Build",
    resume: "grok --resume ",
    home: ".grok",
    variable: "GROK_HOME",
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false
  }
};
var AGENTS = INFO;
var AGENT_IDS = Object.keys(AGENTS);
var list = (words, last = "and") => words.length < 3 ? words.join(` ${last} `) : `${words.slice(0, -1).join(", ")}, ${last} ${words.at(-1)}`;
var settingsFile = (agent) => `~/${AGENTS[agent].home}/settings.json`;
var RULE_FILES = list(
  AGENT_IDS.flatMap((id) => AGENTS[id].rulesFile ?? []),
  "or"
);
var ALL_NAMES = list(AGENT_IDS.map((id) => AGENTS[id].name));
var perAgent = (make) => Object.fromEntries(AGENT_IDS.map((id) => [id, make(id)]));

// src/logs/folders.ts
var defaultRoots = (env = process.env) => perAgent((agent) => {
  const { variable, inside = "", home } = AGENTS[agent];
  const folder = env[variable];
  return folder ? join(folder, inside) : join(homedir(), home);
});

// src/logs/load.ts
import { readdir, stat } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join as join4 } from "node:path";
import { parentPort, Worker } from "node:worker_threads";

// src/shared/collections.ts
var sum = (values) => values.reduce((total, value) => total + value, 0);
var present = (items) => items.filter((item) => !!item);
function increment(counts, key, by = 1) {
  counts.set(key, (counts.get(key) ?? 0) + by);
}
var ranked = (counts) => [...counts].map(([name, count2]) => ({ name, count: count2 })).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
function tally(names) {
  const counts = /* @__PURE__ */ new Map();
  for (const name of names) increment(counts, name);
  return ranked(counts);
}
function median(values) {
  if (!values.length) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2;
}
function firstTime() {
  const seen = /* @__PURE__ */ new Set();
  return (key) => !seen.has(key) && !!seen.add(key);
}

// src/logs/claude.ts
import { basename } from "node:path";

// src/logs/file-chunks.ts
import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { createZstdDecompress, zstdDecompressSync } from "node:zlib";
var CHUNK_SIZE = 1 << 18;
var SMALL_FILE = 1 << 20;
async function* readChunks(file) {
  if (!file.endsWith(".zst")) {
    yield* rawChunks(file);
    return;
  }
  const text = statSync(file).size < SMALL_FILE && unpack(readFileSync(file));
  if (text) yield text;
  else yield* unpackedChunks(file);
}
var spareBuffers = [];
function* rawChunks(file) {
  const descriptor = openSync(file, "r");
  const buffer = spareBuffers.pop() ?? Buffer.allocUnsafeSlow(CHUNK_SIZE);
  try {
    while (true) {
      const size = readSync(descriptor, buffer, 0, CHUNK_SIZE, null);
      if (!size) return;
      yield buffer.subarray(0, size);
    }
  } finally {
    closeSync(descriptor);
    spareBuffers.push(buffer);
  }
}
var isUnfinished = (error) => error.code === "Z_BUF_ERROR";
function unpack(packed) {
  try {
    return zstdDecompressSync(packed);
  } catch (error) {
    if (!isUnfinished(error)) throw error;
  }
}
async function* unpackedChunks(file) {
  const unpacked = createZstdDecompress({ chunkSize: CHUNK_SIZE / 2 });
  const feed = async () => {
    for (const chunk of rawChunks(file)) {
      await new Promise((done) => unpacked.write(chunk, done));
    }
    unpacked.end();
  };
  feed().catch((error) => unpacked.destroy(error));
  try {
    yield* unpacked;
  } catch (error) {
    if (!isUnfinished(error)) throw error;
  }
}

// src/logs/records.ts
var NOTHING = {};
var LONG_LINE = 1e3;
var HEAD_LENGTH = 600;
var NEWLINE = 10;
var headOf = (bytes) => bytes.toString("latin1", 0, HEAD_LENGTH);
function closed(start) {
  try {
    return JSON.parse(`${Buffer.from(start.slice(0, -1), "latin1")}}`);
  } catch {
  }
}
async function* readRecords(file, skim4) {
  const current = new Line(skim4);
  let line = 0;
  for await (const chunk of readChunks(file)) {
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf(NEWLINE, start);
      const isComplete = newline !== -1;
      const end = isComplete ? newline : chunk.length;
      current.add(chunk.subarray(start, end), isComplete);
      start = end + 1;
      if (!isComplete) continue;
      line++;
      const record2 = current.finish();
      if (record2 !== NOTHING) yield { line, record: record2 };
    }
  }
  const record = current.isEmpty ? NOTHING : current.finish();
  if (record !== NOTHING) yield { line: line + 1, record };
}
var Line = class {
  skim;
  bytes = Buffer.alloc(0);
  /** Holds a line that continues in the next chunk. It grows only for lines that need it. */
  store = Buffer.alloc(0);
  stored = 0;
  /** Set when the head of the line was enough. Then the rest passes by and is not stored. */
  skimmed;
  isWhole = false;
  constructor(skim4) {
    this.skim = skim4;
  }
  get isEmpty() {
    return !this.stored && !this.skimmed;
  }
  add(bytes, isComplete) {
    this.bytes = bytes;
    if (!this.skimmed && (this.stored || !isComplete)) {
      this.keep(bytes);
      if (!isComplete && this.stored > LONG_LINE) this.skimmed = this.skim?.(headOf(this.bytes));
    }
    if (this.skimmed) this.isWhole = endsWhole(this.bytes) ?? this.isWhole;
  }
  /** The record of the complete line. After this, the next line can start. */
  finish() {
    const record = this.skimmed ? this.skimmedRecord() : parse(this.bytes, this.skim);
    this.stored = 0;
    this.skimmed = void 0;
    return record;
  }
  skimmedRecord() {
    return this.isWhole ? this.skimmed : void 0;
  }
  keep(bytes) {
    const size = this.stored + bytes.length;
    if (size > this.store.length) {
      const larger = Buffer.allocUnsafeSlow(Math.max(CHUNK_SIZE, 2 * size));
      this.store.copy(larger, 0, 0, this.stored);
      this.store = larger;
    }
    this.stored += bytes.copy(this.store, this.stored);
    this.bytes = this.store.subarray(0, this.stored);
  }
};
function parse(bytes, skim4) {
  const skimmed = bytes.length > LONG_LINE ? skim4?.(headOf(bytes), bytes) : void 0;
  if (skimmed && endsWhole(bytes)) return skimmed;
  const text = bytes.toString();
  if (!text.trim()) return NOTHING;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
  }
}
function endsWhole(bytes) {
  const end = bytes.toString("latin1", Math.max(0, bytes.length - 4096)).trimEnd();
  if (end) return end.endsWith("}") && !/\{"(?<=[^\s:,[]..)\w+":/s.test(end);
}

// src/logs/log-reader.ts
var newSession = (details) => ({
  surface: "unknown",
  kind: "main",
  skillsUsed: /* @__PURE__ */ new Set(),
  events: [],
  badLines: 0,
  ...details
});
var TOOL_NAMES = {
  exit_plan_mode: "ExitPlanMode",
  ask_user: "AskUserQuestion",
  ask_user_question: "AskUserQuestion"
};
var areCounts = (values) => values.every((value) => Number.isSafeInteger(value) && value >= 0);
var optionalString = (value) => typeof value === "string" && value ? value : void 0;
var recordUsage = (session, usage) => {
  session.usage ??= [];
  session.usage.push(usage);
};
var serverIn = (tool) => typeof tool === "string" ? /^mcp__([\w.-]+?)__.+/.exec(tool)?.[1] : void 0;
function recordCall(session, call) {
  session.calls ??= [];
  const explicit = typeof call.server === "string" ? call.server.trim() : "";
  const saved = {
    id: optionalString(call.id) ?? `line:${call.line}:${session.calls.length}`,
    server: explicit || serverIn(call.name)
  };
  session.calls.push(saved);
  return saved;
}
function recordSkillsIn(session, input) {
  const text = typeof input === "string" ? input : JSON.stringify(input ?? "");
  for (const [, skill] of text.matchAll(/skills\/([\w.-]+)\/SKILL\.md/g)) {
    session.skillsUsed.add(skill);
  }
}
var LogReader = class {
  session;
  file;
  constructor(file, session) {
    this.file = file;
    this.session = session;
  }
  finish() {
  }
  momentOf(at, line) {
    return { at, ref: { file: this.file, line } };
  }
  emit(moment2, event) {
    this.session.events.push({ ...moment2, ...event });
  }
};
function isRead(reader, record, line) {
  try {
    reader.add(record, line);
    return true;
  } catch {
    return false;
  }
}
async function readLog(reader, skim4) {
  for await (const { line, record } of readRecords(reader.file, skim4)) {
    if (!record || !isRead(reader, record, line)) reader.session.badLines++;
  }
  reader.finish();
  return reader.session;
}

// src/logs/claude.ts
var SUBAGENT_OF = /([^/\\]+)[/\\]subagents[/\\]/;
var SURFACES = { cli: "terminal", "claude-desktop": "desktop" };
var REFUSED = "The user doesn't want to proceed with this tool use";
var WAS_RUNNING = "this call was stopped while running";
var readClaude = (file) => readLog(new ClaudeReader(file), skim);
var ClaudeReader = class extends LogReader {
  /** True when this version of the log marks what a person typed. */
  marksPeople = false;
  unmarkedMessages = 0;
  /** One answer can be several records with the same message id. */
  answer = { id: "", text: "" };
  tools = /* @__PURE__ */ new Map();
  /** In this mode the app does not ask for permission, so there is nothing to refuse. */
  skipsPermissions = false;
  responses = /* @__PURE__ */ new Map();
  constructor(file) {
    const id = basename(file, ".jsonl");
    const isSubagent2 = id.startsWith("agent-") || file.includes("/subagents/");
    super(file, newSession({ id, agent: "claude", kind: isSubagent2 ? "subagent" : "main" }));
    this.session.parent = SUBAGENT_OF.exec(file)?.[1];
  }
  add(record, line) {
    this.readDetails(record);
    const at = Date.parse(record.timestamp);
    if (Number.isNaN(at)) return;
    const moment2 = this.momentOf(at, line);
    if (record.type === "attachment") this.readAttachment(record.attachment ?? {}, moment2);
    const isInlineSubagent = (record.isSidechain || record.parent_tool_use_id) && this.session.kind !== "subagent";
    if (isInlineSubagent) return;
    if (record.type === "system" && record.subtype === "compact_boundary") {
      this.emit(moment2, {
        type: "compacted",
        manual: record.compactMetadata?.trigger === "manual"
      });
    }
    if (record.type === "user") this.readUser(record, moment2);
    if (record.type === "assistant") this.readAssistant(record, moment2);
  }
  finish() {
    for (const usage of [...this.responses.values()].flat()) recordUsage(this.session, usage);
    if (!this.marksPeople && this.unmarkedMessages > 0 && this.session.kind === "main") {
      this.session.unreadable = "This older log does not mark which messages a person typed.";
    }
  }
  readDetails({ sessionId, cwd, version, entrypoint, permissionMode }) {
    const { session } = this;
    if (permissionMode) this.skipsPermissions = permissionMode === "bypassPermissions";
    if (sessionId && session.kind !== "subagent") session.id = sessionId;
    if (cwd) session.project ??= cwd;
    if (version) session.version = version;
    if (!entrypoint) return;
    session.surface = SURFACES[entrypoint] ?? "unknown";
    if (session.kind === "main" && String(entrypoint).startsWith("sdk")) session.kind = "automatic";
  }
  readAttachment(attachment, moment2) {
    if (attachment.type === "instructions" && Array.isArray(attachment.files)) {
      const size = sum(attachment.files.map((file) => file?.content?.length ?? 0));
      this.session.instructionChars = Math.max(this.session.instructionChars ?? 0, size);
    }
    if (attachment.type === "deferred_tools_delta") this.readServers(attachment.addedNames);
    if (attachment.type !== "queued_command") return;
    if (attachment.origin?.kind !== "human") return this.emit(moment2, { type: "auto" });
    this.marksPeople = true;
    this.emit(moment2, { type: "human", text: typedText(textOf(attachment.prompt)), queued: true });
  }
  readServers(tools) {
    for (const tool of Array.isArray(tools) ? tools : []) {
      const server = serverIn(tool);
      if (!server) continue;
      this.session.servers ??= /* @__PURE__ */ new Set();
      this.session.servers.add(server);
    }
  }
  readUser(record, moment2) {
    const content = record.message?.content;
    const raw = textOf(content);
    this.readCommandsAndSkills(raw, record.isMeta);
    const results = Array.isArray(content) ? content.filter((block) => block?.type === "tool_result") : [];
    for (const result of results) this.readToolResult(result, record, moment2);
    if (raw.startsWith("[Request interrupted") || record.interruptedMessageId) {
      this.emit(moment2, { type: "turn_stop", byPerson: true });
    } else if (record.origin?.kind === "human") {
      this.marksPeople = true;
      this.readTyped(raw, record.promptSource === "queued", moment2);
    } else if (record.origin?.kind || raw.startsWith("<teammate-message")) {
      this.emit(moment2, { type: "auto" });
    } else if (!results.length && !record.isMeta && !record.isCompactSummary && isFreeText(raw)) {
      if (this.session.kind !== "main") return this.emit(moment2, { type: "auto" });
      this.unmarkedMessages++;
      this.emit(moment2, { type: "turn_stop", byPerson: false });
    }
  }
  readTyped(raw, queued, moment2) {
    if (raw.startsWith("<bash-input>")) this.emit(moment2, { type: "auto" });
    else this.emit(moment2, { type: "human", text: typedText(raw), queued });
  }
  readCommandsAndSkills(raw, isMeta) {
    const command = raw.match(/^<command-name>\/?([\w:.-]+)<\/command-name>/)?.[1];
    if (command) {
      this.session.commands ??= /* @__PURE__ */ new Set();
      this.session.commands.add(command);
    }
    const skill = isMeta && raw.match(/^Base directory for this skill: .*\/skills\/([\w.-]+)\s*(?:\n|$)/)?.[1];
    if (skill) this.session.skillsUsed.add(skill);
  }
  readToolResult(result, { toolDenialBeforeRun }, moment2) {
    const text = textOf(result.content);
    if (!result.is_error || !text.startsWith(REFUSED)) return;
    const unknown = { tool: "", batch: `${this.file}:${moment2.ref.line}` };
    const call = this.tools.get(result.tool_use_id) ?? unknown;
    const wasRunning = text.includes(WAS_RUNNING) || this.skipsPermissions && toolDenialBeforeRun !== true;
    this.emit(moment2, { type: "refused", ...call, wasRunning });
  }
  readAssistant(record, moment2) {
    if (record.isApiErrorMessage) return this.emit(moment2, { type: "turn_stop", byPerson: false });
    const message = record.message ?? {};
    const { line } = moment2.ref;
    const usage = responseUsage(message, moment2.at, line);
    if (usage) this.responses.set(message.id || `line:${line}`, usage);
    if (!Array.isArray(message.content)) return;
    if (message.id !== this.answer.id) this.answer = { id: message.id, text: "" };
    this.answer.text += textOf(message.content);
    for (const block of message.content) this.readBlock(block, message.id, moment2);
    if (message.stop_reason === "end_turn") {
      this.emit(moment2, { type: "turn_end", lastText: this.answer.text });
    }
  }
  readBlock(block, messageId, moment2) {
    if (!block) return;
    if (["tool_use", "server_tool_use", "mcp_tool_use"].includes(block.type)) {
      if (!block.id || !this.tools.has(block.id)) {
        const server = block.server_name ?? block.server;
        recordCall(this.session, { id: block.id, name: block.name, line: moment2.ref.line, server });
      }
      this.tools.set(block.id, { tool: String(block.name), batch: String(messageId) });
    }
    if (block.type === "tool_use") {
      if (block.name === "Skill" && block.input?.skill) {
        this.session.skillsUsed.add(String(block.input.skill));
      }
      recordSkillsIn(this.session, block.input);
      this.emit(moment2, { type: "agent" });
    }
    if (block.type === "text" && block.text?.trim()) this.emit(moment2, { type: "agent" });
  }
};
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((block) => block?.type === "text").map((block) => block.text ?? "").join("\n");
}
function typedText(raw) {
  const command = raw.match(/<command-name>\/?([\w:.-]+)<\/command-name>/);
  if (command) return `/${command[1]}`;
  return raw.replace(/<(pasted_content|system-reminder)\b[\s\S]*?<\/\1[^>]*>/g, "").trim();
}
var isFreeText = (raw) => raw.trim() !== "" && !/^\s*(<|This session is being continued|Caveat:)/.test(raw);
var TOKEN_COUNTERS = [
  "input_tokens",
  "output_tokens",
  "cache_read_input_tokens",
  "cache_creation_input_tokens"
];
function cacheWrites(usage) {
  const inUsage = {
    write5: usage.cache_creation?.ephemeral_5m_input_tokens ?? 0,
    write60: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0
  };
  const total = usage.cache_creation_input_tokens ?? inUsage.write5 + inUsage.write60;
  if (total <= inUsage.write5 + inUsage.write60 || !Array.isArray(usage.iterations)) {
    return { ...inUsage, total };
  }
  const inSteps = (key) => sum(usage.iterations.map((step) => step?.cache_creation?.[key] ?? 0));
  const write5 = inSteps("ephemeral_5m_input_tokens");
  const write60 = inSteps("ephemeral_1h_input_tokens");
  const isComplete = areCounts([write5, write60]) && write5 + write60 === total;
  return isComplete ? { write5, write60, total } : { ...inUsage, total };
}
function tokenCounts(usage, { id, model, at }) {
  const { input_tokens: input, output_tokens: output, cache_read_input_tokens: read = 0 } = usage;
  const { write5, write60, total } = cacheWrites(usage);
  if (!areCounts([input, output, read, write5, write60, total])) return;
  if (!(input || output || read || total)) return;
  const base = { id, at, model, input, output, read };
  const unpriced = total - write5 - write60;
  return unpriced < 0 ? { ...base, unpriced: total } : { ...base, write5, write60, unpriced };
}
var conditionsOf = ({ speed, inference_geo }) => ({
  ...speed === "fast" && { speed },
  ...inference_geo === "us" && { isUsOnly: true }
});
function responseUsage(message, at, line) {
  const conditions = conditionsOf(message.usage ?? {});
  return partsOf(message, at, line)?.map((part) => ({ ...part, ...conditions }));
}
function partsOf(message, at, line) {
  const { usage } = message;
  if (!usage || message.stop_reason === null) return;
  const id = optionalString(message.id) ?? `line:${line}`;
  const model = typeof message.model === "string" ? message.model : void 0;
  const whole = tokenCounts(usage, { id, model, at });
  if (!whole) return;
  if (!model || !Array.isArray(usage.iterations)) return [whole];
  const steps = usage.iterations;
  const usesOtherModel = (step) => !!optionalString(step?.model) && step.model !== model;
  if (!steps.some(usesOtherModel)) return [whole];
  const addUpToWhole = (part) => TOKEN_COUNTERS.every((key) => sum(part.map((step) => step?.[key] ?? 0)) === (usage[key] ?? 0));
  const isSeparate = addUpToWhole(steps.filter((step) => !usesOtherModel(step)));
  if (!isSeparate && !addUpToWhole(steps)) return [whole];
  const parts = steps.flatMap((step, i) => {
    if (isSeparate && !usesOtherModel(step)) return [];
    const stepModel = usesOtherModel(step) ? step.model : model;
    return [tokenCounts(step ?? {}, { id: `${id}:iteration:${i}`, model: stepModel, at })];
  });
  const known = parts.filter((part) => part !== void 0);
  if (known.length < parts.length) return [whole];
  return isSeparate ? [whole, ...known] : known;
}
var COPY = /^(\{"type":"(?:api-request(?:-blob|-shape)?|data-flow-records)",(?:"\w+":(?:"[^"\\]*"|\w+),)*)"\w+":[[{]/;
var ATTACHMENT = /^\{(?:"\w+":(?:"[^"\\]*"|\w+),)*"attachment":\{"type":"(\w+)"/;
var RESULT = /^\{(?:"\w+":(?:"[^"\\]*"|\w+),)*"type":"user","message":\{"role":"user","content":\[\{(?:"tool_use_id":"[^"\\]*",)?"type":"tool_result"/;
var MORE_THAN_RESULT = ['"origin":{"kind":', '"interruptedMessageId":', REFUSED];
var ATTACHMENTS = /* @__PURE__ */ new Set(["instructions", "queued_command", "deferred_tools_delta"]);
var skim = (head, bytes) => {
  const copy = COPY.exec(head);
  if (copy) return closed(copy[1]);
  if (!bytes) return;
  const attachment = ATTACHMENT.exec(head)?.[1];
  const isSkippable = attachment ? !ATTACHMENTS.has(attachment) : isPlainResult(head, bytes);
  if (isSkippable) return sessionDetails(bytes);
};
function isPlainResult(head, bytes) {
  if (!RESULT.test(head) || MORE_THAN_RESULT.some((mark) => bytes.includes(mark))) return false;
  const end = bytes.indexOf('},"uuid":"');
  return end !== -1 && !bytes.subarray(0, end).includes('"type":"text"');
}
function sessionDetails(bytes) {
  const start = bytes.lastIndexOf(',"entrypoint":');
  if (start === -1) return;
  try {
    const json = `{${bytes.toString("utf8", start + 1)}`;
    const { entrypoint, cwd, sessionId, version } = JSON.parse(json);
    if (entrypoint && cwd && sessionId && version) return { entrypoint, cwd, sessionId, version };
  } catch {
  }
}

// src/logs/codex.ts
import { basename as basename2 } from "node:path";
var TOOL_CALLS = /* @__PURE__ */ new Set([
  "function_call",
  "custom_tool_call",
  "local_shell_call",
  "web_search_call",
  "tool_search_call",
  "mcp_call"
]);
var WORK_EVENTS = /* @__PURE__ */ new Set(["task_started", "user_message", "agent_message", "item_completed"]);
var NOBODY = /^(codex_exec|subagent|guardian_review|memory_consolidation)$|automation|schedule/;
var readCodex = (file) => readLog(new CodexReader(file), skim2);
var Timeline = class {
  events = [];
  /** True when something already happened in this turn. A message after that was waiting. */
  isActive = false;
  add(moment2, event) {
    this.events.push({ ...moment2, ...event });
  }
  removeLastTurnStart() {
    this.events.splice(
      this.events.findLastIndex((event) => event.type === "turn_start"),
      1
    );
  }
};
var CodexReader = class extends LogReader {
  hasDetails = false;
  model;
  speed;
  newer = new Timeline();
  older = new Timeline();
  timelines = [this.newer, this.older];
  isTurnOpen = false;
  turnStart = 0;
  /** A command after ! goes to the terminal, not to the agent, but Codex saves it as a turn. */
  isShellTurn = false;
  /** The first part of a fork repeats the first chat. */
  isCopied = false;
  forkedAt = 0;
  /** An exported file can contain several threads, and each one counts its own tokens. */
  thread = "";
  totals = /* @__PURE__ */ new Map();
  /** False until something happens in the thread. */
  hasWorked = false;
  /** True when the log already had the tokens of the last answer in a record of their own. */
  isRecorded = false;
  calls = /* @__PURE__ */ new Map();
  constructor(file) {
    super(file, newSession({ id: basename2(file).replace(/\.jsonl(\.zst)?$/, ""), agent: "codex" }));
  }
  add(record, line) {
    const payload = record.payload ?? {};
    const isDetails = record.type === "session_meta";
    if (isDetails && !this.hasDetails) this.readDetails(payload);
    const at = Date.parse(record.timestamp);
    if (Number.isNaN(at)) return;
    const moment2 = this.momentOf(at, line);
    if (isDetails) this.readThread(payload, at);
    if (this.isCopied && payload.type === "task_started") this.isCopied = this.isCopy(payload, at);
    if (record.type === "token_usage_record") {
      this.readUsage(payload, at);
    } else if (record.type === "event_msg" && payload.type === "token_count") {
      this.readTokens(payload, at);
    } else if (!this.isCopied) {
      this.readRecord(record.type, payload, moment2);
    }
  }
  finish() {
    const hasNewer = this.newer.events.some((event) => event.type === "human");
    this.session.events = (hasNewer ? this.newer : this.older).events;
    if (!this.hasDetails) this.session.unreadable = "This log has no session details.";
  }
  readRecord(type, payload, moment2) {
    if (type === "response_item" || WORK_EVENTS.has(payload.type)) this.hasWorked = true;
    if (type === "turn_context" && typeof payload.model === "string") this.model = payload.model;
    if (type === "compacted") this.addToBoth(moment2, { type: "compacted", manual: false });
    if (type === "response_item") this.readResponseItem(payload, moment2);
    if (type === "event_msg") this.readEvent(payload, moment2);
  }
  addToBoth(moment2, event) {
    for (const timeline of this.timelines) timeline.add(moment2, event);
  }
  setActive(isActive) {
    for (const timeline of this.timelines) timeline.isActive = isActive;
  }
  readDetails(details) {
    this.hasDetails = true;
    this.session.id = details.id ?? this.session.id;
    this.session.project = details.cwd;
    this.session.version = details.cli_version;
    this.session.kind = kindOf(details);
    this.session.isHelper = this.session.kind === "subagent" && !isStarted(details);
    this.session.parent = optionalString(details.source?.subagent?.thread_spawn?.parent_thread_id);
    this.session.surface = surfaceOf(details);
  }
  readThread(details, at) {
    const isThisSession = details.id === this.session.id;
    if (details.forked_from_id && !this.session.forkedFrom && isThisSession) {
      this.session.forkedFrom = details.forked_from_id;
      this.isCopied = true;
      this.forkedAt = at;
    }
    if (this.isCopied && !isThisSession) return;
    const thread = details.id ?? this.session.id;
    if (thread !== this.thread) {
      this.hasWorked = false;
      this.model = void 0;
    }
    this.thread = thread;
    this.model = optionalString(details.model) ?? this.model;
  }
  /**
   * Older versions copy the first chat into a fork, with the time of the fork on each line.
   * Only the start time inside a turn stays true.
   */
  isCopy(turn, at) {
    return turn.started_at ? at - turn.started_at * 1e3 > 3e3 : at - this.forkedAt < 1e3;
  }
  /**
   * Newer logs have a record for each answer. It also covers the work of a
   * summary, which the totals leave out.
   */
  readUsage(payload, at) {
    const tokens = countsIn(payload.usage ?? {});
    const id = optionalString(payload.response_id);
    if (!tokens || !id || this.isCopied) return;
    this.isRecorded = true;
    const { input, output, read, writes: unpriced } = tokens;
    const model = optionalString(payload.model) ?? this.model;
    this.recordAnswer({ id, at, model, input, output, read, unpriced });
  }
  /**
   * Older logs have only totals, so the tokens of one answer are the
   * difference from the total before.
   */
  readTokens(payload, at) {
    const total = tokenTotals(payload);
    if (!total) return;
    const before = this.totals.get(this.thread) ?? totalsBefore(payload, total);
    const input = total.input - (before?.input ?? 0);
    const output = total.output - (before?.output ?? 0);
    const read = total.read - (before?.read ?? 0);
    const unpriced = total.writes - (before?.writes ?? 0);
    const isLower = input < 0 || output < 0 || read < 0 || unpriced < 0;
    if (isLower || !(input || output || read || unpriced)) return;
    this.totals.set(this.thread, total);
    const { isRecorded } = this;
    this.isRecorded = false;
    if (isRecorded || this.isCopied || !this.hasWorked) return;
    const id = [this.thread, total.input, total.output, total.read, total.writes].join(":");
    this.recordAnswer({ id, at, model: this.model, input, output, read, unpriced });
  }
  recordAnswer(usage) {
    recordUsage(this.session, this.speed ? { ...usage, speed: this.speed } : usage);
  }
  readToolCall(item, line) {
    const id = item.call_id ?? item.id;
    const known = this.calls.get(id);
    if (known) {
      if (typeof item.server === "string" && item.server.trim()) known.server = item.server.trim();
      return;
    }
    const server = item.server ?? item.server_name ?? item.server_label ?? /^mcp__(.+?)(?:__)?$/.exec(item.namespace)?.[1];
    const call = recordCall(this.session, { id, name: item.name ?? item.tool, line, server });
    if (id) this.calls.set(id, call);
  }
  readResponseItem(item, moment2) {
    if (TOOL_CALLS.has(item.type)) {
      this.readToolCall(item, moment2.ref.line);
      recordSkillsIn(this.session, item.arguments ?? item.input);
      this.addToBoth(moment2, { type: "agent" });
      this.setActive(true);
    }
    if (item.type === "message" && item.role === "user") this.readAppText(textOf2(item.content));
  }
  /**
   * Text that the app adds for the agent: a skill, a command of the
   * person, or the rules of the project.
   */
  readAppText(text) {
    const skill = text.match(
      /^<skill>\s*<name>([\w.-]+)<\/name>\s*<path>[^<]+\/SKILL\.md<\/path>/
    )?.[1];
    if (skill) this.session.skillsUsed.add(skill);
    const isQuiet = this.timelines.every((timeline) => !timeline.isActive);
    if (text.startsWith("<user_shell_command>") && this.isTurnOpen && isQuiet) {
      for (const timeline of this.timelines) timeline.removeLastTurnStart();
      this.isTurnOpen = false;
      this.isShellTurn = true;
    }
    const rules = text.match(
      /^# AGENTS\.md instructions[\s\S]*?<INSTRUCTIONS>([\s\S]*?)<\/INSTRUCTIONS>/
    )?.[1];
    if (rules !== void 0) {
      const size = rules.trim().length;
      this.session.instructionChars = Math.max(this.session.instructionChars ?? 0, size);
    }
  }
  readEvent(payload, moment2) {
    switch (payload.type) {
      case "thread_settings_applied":
        this.speed = optionalString(payload.thread_settings?.service_tier);
        return;
      case "item_completed":
        return this.readItem(payload.item ?? {}, moment2);
      case "user_message":
        return this.readTyped(this.older, payload.message ?? "", moment2);
      case "agent_message":
        return this.readAnswer(this.older, payload.message, moment2);
      case "task_started":
        return this.startTurn(moment2);
      case "task_complete":
      case "turn_aborted":
        return this.endTurn(payload, moment2);
    }
  }
  readItem(item, moment2) {
    if (item.type === "McpToolCall") this.readToolCall(item, moment2.ref.line);
    if (item.type === "UserMessage") this.readTyped(this.newer, textOf2(item.content), moment2);
    if (item.type === "AgentMessage") this.readAnswer(this.newer, textOf2(item.content), moment2);
    if (item.type === "CommandExecution") recordSkillsIn(this.session, item.command);
  }
  readTyped(timeline, raw, moment2) {
    const queued = this.isTurnOpen && timeline.isActive;
    const at = this.isTurnOpen && !queued ? this.turnStart : moment2.at;
    timeline.add({ ...moment2, at }, { type: "human", text: typedText2(raw), queued });
    timeline.isActive = true;
  }
  readAnswer(timeline, text, moment2) {
    if (!text?.trim()) return;
    timeline.add(moment2, { type: "agent" });
    timeline.isActive = true;
  }
  startTurn(moment2) {
    this.isShellTurn = false;
    if (this.isTurnOpen) this.addToBoth(moment2, { type: "turn_stop", byPerson: false });
    this.addToBoth(moment2, { type: "turn_start" });
    this.isTurnOpen = true;
    this.turnStart = moment2.at;
    this.setActive(false);
  }
  endTurn(payload, moment2) {
    if (this.isShellTurn) {
      this.isShellTurn = false;
      return;
    }
    this.isTurnOpen = false;
    if (payload.type === "turn_aborted") {
      this.addToBoth(moment2, { type: "turn_stop", byPerson: payload.reason === "interrupted" });
    } else if (payload.error) {
      this.addToBoth(moment2, { type: "turn_stop", byPerson: false });
    } else {
      this.addToBoth(moment2, {
        type: "turn_end",
        lastText: optionalString(payload.last_agent_message) ?? ""
      });
    }
  }
};
function kindOf({ source, thread_source = "" }) {
  if (source && typeof source === "object") return "subagent";
  return source === "exec" || NOBODY.test(thread_source ?? "") ? "automatic" : "main";
}
var isStarted = ({ source }) => !!source.subagent?.thread_spawn || source.subagent === "review";
function surfaceOf({ source, originator }) {
  if (/desktop/i.test(originator ?? "")) return "desktop";
  return source === "cli" || /tui|cli/i.test(originator ?? "") ? "terminal" : "unknown";
}
var textOf2 = (content) => Array.isArray(content) ? content.map((block) => block?.text ?? "").join("\n") : "";
function typedText2(raw) {
  const parts = raw.split(/^## My request(?: for Codex)?:[ \t]*$/m);
  return parts.at(-1).replace(/<environment_context>[\s\S]*?<\/environment_context>/g, "").replace(
    /<send_user_message_question_reply>([\s\S]*?)<\/send_user_message_question_reply>/g,
    (_, replies) => answersIn(replies)
  ).trim();
}
function answersIn(replies) {
  try {
    return JSON.parse(replies).map((reply) => reply.answer ?? "").join("\n");
  } catch {
    return "";
  }
}
var tokenTotals = (payload) => countsIn(payload.info?.total_token_usage ?? payload);
function countsIn(usage) {
  const { input_tokens: input, output_tokens: output } = usage;
  const { cached_input_tokens: read = 0, cache_write_input_tokens: writes = 0 } = usage;
  if (!areCounts([input, output, read, writes])) return;
  const hasSeparateWrites = usage.total_tokens === input + output + writes;
  const fresh = input - read - (hasSeparateWrites ? 0 : writes);
  if (fresh >= 0) return { input: fresh, output, read, writes };
}
function totalsBefore({ info }, total) {
  const first = tokenTotals({ info: { total_token_usage: info?.last_token_usage } });
  if (!first) return;
  const before = {
    input: total.input - first.input,
    output: total.output - first.output,
    read: total.read - first.read,
    writes: total.writes - first.writes
  };
  return areCounts(Object.values(before)) ? before : void 0;
}
var START = /^\{"timestamp":"([^"\\]+)",(?:"ordinal":\d+,)?"type":"(\w+)","payload":\{(?:"type":"(\w+)",)?/;
var TYPES = /* @__PURE__ */ new Set([
  "session_meta",
  "turn_context",
  "response_item",
  "event_msg",
  "compacted",
  "token_usage_record"
]);
var EVENTS = /* @__PURE__ */ new Set([
  "token_count",
  "item_completed",
  "thread_settings_applied",
  "user_message",
  "agent_message",
  "task_started",
  "task_complete",
  "turn_aborted"
]);
var MCP_CALL = /"item":(\{"type":"McpToolCall",(?:"\w+":"[^"\\]*",)*)"arguments":/;
var MESSAGE = /"type":"message",(?:"id":"[^"\\]*",)?"role":"(\w+)"(?:,"content":\[\{"type":"input_text","text":"(.{20}))?/;
var APP_TEXT = /^(\\u|<skill>|<user_shell_com|# AGENTS)/;
var skim2 = (head, bytes) => {
  const [, timestamp, type, inner] = START.exec(head) ?? [];
  if (!type) return;
  if (type === "compacted") return { timestamp, type };
  if (!TYPES.has(type)) return NOTHING;
  if (!inner) return;
  if (type === "event_msg") return skimEvent(head, bytes, { timestamp, type, inner });
  if (type === "response_item" && !TOOL_CALLS.has(inner)) return skimMessage(head, inner);
};
function skimEvent(head, bytes, { timestamp, type, inner }) {
  if (!EVENTS.has(inner)) return NOTHING;
  if (inner !== "item_completed") return;
  const call = MCP_CALL.exec(head)?.[1];
  const item = call ? closed(call) : void 0;
  if (item?.id && item.server && item.tool) {
    return { timestamp, type, payload: { type: inner, item } };
  }
  const isCommand2 = head.includes('"item":{"type":"CommandExecution"');
  if (bytes && isCommand2 && !bytes.includes("SKILL.md")) return NOTHING;
}
function skimMessage(head, inner) {
  if (inner !== "message") return NOTHING;
  const [, role, text] = MESSAGE.exec(head) ?? [];
  if (role && (role !== "user" || text && !APP_TEXT.test(text))) return NOTHING;
}

// src/logs/copilot.ts
import { basename as basename3, dirname } from "node:path";
var REFUSED2 = "The user rejected this tool call";
var skim3 = (head, bytes) => {
  const isResult = head.startsWith('{"type":"tool.execution_complete",');
  if (isResult && bytes && !bytes.includes(REFUSED2)) return NOTHING;
};
var readCopilot = (file) => readLog(new CopilotReader(file), skim3);
var CopilotReader = class extends LogReader {
  tools = /* @__PURE__ */ new Map();
  shutdowns = /* @__PURE__ */ new Map();
  /**
   * Older versions do not mark typed messages, so these wait for proof. One run of a script sends
   * one message, so more messages prove a person.
   */
  unproven = [];
  unknownMessages = 0;
  scriptMessages = 0;
  constructor(file) {
    super(file, newSession({ id: basename3(dirname(file)), agent: "copilot", surface: "terminal" }));
  }
  add(record, line) {
    const at = Date.parse(record.timestamp);
    const data = record.data ?? {};
    const isSubagent2 = record.agentId || data.parentToolCallId;
    if (Number.isNaN(at) || isSubagent2) return;
    this.readRecord(record.type, data, this.momentOf(at, line));
  }
  finish() {
    this.endRun(false);
    for (const [id, { name, line, server }] of this.tools) {
      recordCall(this.session, { id, name, line, server });
    }
    this.readTokens();
    if (this.session.events.some((event) => event.type === "human")) return;
    if (this.unknownMessages) {
      this.session.unreadable = "This older log does not mark which messages a person typed.";
    } else if (this.scriptMessages) this.session.kind = "automatic";
  }
  readRecord(type, data, moment2) {
    switch (type) {
      case "session.start":
        this.session.id = data.sessionId ?? this.session.id;
        this.session.version = data.copilotVersion;
        return this.startRun(data);
      case "session.resume":
        return this.startRun(data);
      case "session.shutdown":
        if (data.modelMetrics) {
          const start = data.sessionStartTime ?? moment2.at;
          this.shutdowns.set(start, { at: moment2.at, models: data.modelMetrics });
        }
        return;
      case "session.compaction_complete":
        if (!data.success) return;
        return this.emit(moment2, { type: "compacted", manual: data.trigger === "manual" });
      case "session.error":
        return this.emit(moment2, { type: "turn_stop", byPerson: false });
      case "system.notification":
        return this.emit(moment2, { type: "auto" });
      case "skill.invoked":
        if (typeof data.name === "string") this.session.skillsUsed.add(data.name);
        return;
      case "user.message":
        return this.readUser(data, moment2);
      case "assistant.message":
        return this.readAssistant(data, moment2);
      case "tool.execution_start":
        return this.readToolStart(data);
      case "tool.execution_complete":
        return this.readToolResult(data, moment2);
      case "abort":
        return this.readAbort(data, moment2);
    }
  }
  startRun(data) {
    this.endRun(false);
    this.session.project ??= data.context?.cwd;
  }
  /** Decides if the messages of a run came from a person. */
  endRun(isPerson) {
    if (!isPerson && this.unproven.length < 2) {
      const { events } = this.session;
      for (const message of this.unproven) {
        this.unknownMessages++;
        const { at, ref } = message;
        events[events.indexOf(message)] = { at, ref, type: "turn_stop", byPerson: false };
      }
    }
    this.unproven = [];
  }
  readUser(data, moment2) {
    const text = String(data.content ?? "").trim();
    if (!text || data.source) return this.emit(moment2, { type: "auto" });
    const isQueued2 = data.delivery === "queued";
    if (data.delivery && !data.clientTurnId && !isQueued2) {
      this.scriptMessages++;
      return this.emit(moment2, { type: "auto" });
    }
    const message = { ...moment2, type: "human", text, queued: isQueued2 };
    if (!data.delivery) this.unproven.push(message);
    this.session.events.push(message);
  }
  readAssistant(data, moment2) {
    const requests = data.toolRequests ?? [];
    const { line } = moment2.ref;
    for (const { toolCallId: id, name, mcpServerName: server } of requests) {
      if (!id) recordCall(this.session, { id, name, line, server });
      else if (!this.tools.has(id)) {
        this.tools.set(id, { name, batch: String(data.messageId), line, server });
      }
    }
    const text = String(data.content ?? "");
    const hasText2 = text.trim() !== "";
    if (hasText2 || requests.length) this.emit(moment2, { type: "agent" });
    if (hasText2 && !requests.length) this.emit(moment2, { type: "turn_end", lastText: text });
  }
  readToolStart(data) {
    const tool = this.tools.get(data.toolCallId);
    if (tool && data.mcpServerName) tool.server = data.mcpServerName;
  }
  readToolResult(data, moment2) {
    if (data.success || !String(data.error?.message ?? "").startsWith(REFUSED2)) return;
    const unknown = { name: "", batch: `${this.file}:${moment2.ref.line}` };
    const { name, batch } = this.tools.get(data.toolCallId) ?? unknown;
    this.emit(moment2, { type: "refused", tool: TOOL_NAMES[name] ?? name, batch });
  }
  readAbort(data, moment2) {
    const byPerson = /^user[ _]initiated$/.test(data.reason ?? "");
    const last = this.session.events.at(-1);
    const isRepeated = last?.type === "turn_stop" && last.byPerson === byPerson;
    if (!isRepeated) this.emit(moment2, { type: "turn_stop", byPerson });
    if (byPerson) this.endRun(true);
  }
  /** The totals at a shutdown include every message, so we do not read the tokens of each one. */
  readTokens() {
    for (const [start, { at, models }] of this.shutdowns) {
      for (const [model, metric] of Object.entries(models)) {
        const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = metric?.usage ?? {};
        const counts = [inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens];
        if (!areCounts(counts)) continue;
        const input = inputTokens - cacheReadTokens - cacheWriteTokens;
        if (input < 0 || !(inputTokens + outputTokens)) continue;
        recordUsage(this.session, {
          id: `${start}:${model}`,
          at,
          model,
          input,
          output: outputTokens,
          read: cacheReadTokens,
          unpriced: cacheWriteTokens
        });
      }
    }
  }
};

// src/logs/gemini.ts
import { readFile } from "node:fs/promises";
import { dirname as dirname2, join as join2 } from "node:path";
var INTERRUPTED = "[The previous response was interrupted before it completed.]";
var SHELL = "I ran the following shell command:";
var MAX_DELAY = 5e3;
async function readGemini(file, logs = /* @__PURE__ */ new Map()) {
  const folder = dirname2(dirname2(file));
  if (!logs.has(folder)) logs.set(folder, readPromptLog(folder));
  const [log, prompts, project] = await Promise.all([
    readLines(file),
    logs.get(folder),
    readFile(join2(folder, ".project_root"), "utf8").then(
      (text) => text.trim(),
      () => void 0
    )
  ]);
  const reader = new GeminiReader(file, log, prompts);
  reader.session.project = project;
  for (const { line, record } of log.lines) reader.add(record, line);
  reader.finish();
  return reader.session;
}
var GeminiReader = class extends LogReader {
  prompts;
  usedPrompts = /* @__PURE__ */ new Set();
  /** The record that comes after each one. */
  next;
  typedMessages = 0;
  unmarkedMessages = 0;
  constructor(file, { details, lines, badLines }, prompts) {
    const kind = details.kind === "subagent" ? "subagent" : "main";
    super(
      file,
      newSession({
        id: details.sessionId ?? "",
        agent: "gemini",
        surface: "terminal",
        kind,
        badLines
      })
    );
    this.prompts = prompts;
    this.next = new Map(lines.map(({ record }, i) => [record, lines[i + 1]?.record]));
    this.skipShellCommands(lines);
  }
  add(record, line) {
    const at = Date.parse(record.timestamp);
    if (Number.isNaN(at)) return;
    const moment2 = this.momentOf(at, line);
    if (record.type === "user") this.readUser(record, moment2);
    if (record.type === "gemini") this.readAnswer(record, moment2);
    if (record.type === "error") this.emit(moment2, { type: "turn_stop", byPerson: false });
    if (isCancelLine(record)) this.emit(moment2, { type: "turn_stop", byPerson: true });
  }
  finish() {
    if (!this.typedMessages && this.unmarkedMessages > 0) {
      this.session.unreadable = "This log does not mark which messages a person typed.";
    }
  }
  /** The prompt log lists a ! command without the !, so it must not match another message. */
  skipShellCommands(lines) {
    for (const { record } of lines) {
      const text = record.type === "user" ? firstText(record.content) : "";
      if (!text.startsWith(SHELL)) continue;
      const at = Date.parse(record.timestamp);
      for (const prompts of this.prompts.values()) {
        const command = prompts.findLast(
          (p) => p.at <= at && !this.usedPrompts.has(p) && text.includes(`
${p.text}
`)
        );
        if (command) this.usedPrompts.add(command);
      }
    }
  }
  readUser({ content }, moment2) {
    const text = firstText(content);
    const isToolResult = Array.isArray(content) && content.some((part) => part?.functionResponse);
    if (!text || isToolResult || text.startsWith("<session_context>")) return;
    if (text.startsWith(SHELL)) return this.emit(moment2, { type: "auto" });
    const prompt = this.findPrompt(text, moment2.at);
    if (prompt) {
      this.usedPrompts.add(prompt);
      this.typedMessages++;
      return this.emit(moment2, { type: "human", text: prompt.text, queued: false });
    }
    this.unmarkedMessages++;
    this.emit(moment2, { type: "turn_stop", byPerson: false });
  }
  /**
   * What the person typed for this message. A message with a file
   * (@name) differs from what was typed.
   */
  findPrompt(text, at) {
    const matching = (prompts = []) => {
      const last = prompts.findLast((p) => p.at <= at);
      if (!last || this.usedPrompts.has(last) || /^[/!]/.test(last.text)) return;
      if (last.text === text || last.text.includes("@")) return last;
    };
    const own = matching(this.prompts.get(this.session.id));
    if (own) return own;
    for (const [id, prompts] of this.prompts) {
      const other = id === this.session.id ? void 0 : matching(prompts);
      if (other && at - other.at < MAX_DELAY) return other;
    }
  }
  readAnswer(record, moment2) {
    const text = textOf3(record.content);
    const tools = record.toolCalls ?? [];
    this.readTokens(record, moment2);
    for (const tool of tools) this.readTool(tool, moment2.ref.line);
    if (text === INTERRUPTED || !text.trim() && !tools.length) return;
    this.emit(moment2, { type: "agent" });
    if (!tools.length) return this.emit(moment2, { type: "turn_end", lastText: text });
    this.readCancelledTools(record, tools, moment2);
  }
  readTool(tool, line) {
    const server = tool.serverName ?? /\(([^()]+) MCP Server\)$/.exec(tool.displayName ?? "")?.[1];
    recordCall(this.session, { id: tool.id, name: tool.name, line, server });
    const isSkill = tool.name === "activate_skill" && tool.status === "success";
    if (isSkill && typeof tool.args?.name === "string") this.session.skillsUsed.add(tool.args.name);
  }
  readCancelledTools(record, tools, moment2) {
    const cancelled = tools.filter((tool) => tool.status === "cancelled");
    if (!cancelled.length) return;
    const refused = cancelled.find(
      (tool) => JSON.stringify(tool.result ?? "").includes("Reason: User denied execution")
    );
    const at = Date.parse((refused ?? cancelled[0])?.timestamp) || moment2.at;
    const emit = (event) => this.emit({ ...moment2, at }, event);
    if (refused) {
      const tool = TOOL_NAMES[refused.name] ?? String(refused.name);
      emit({ type: "refused", tool, batch: record.id });
    } else if (!isCancelLine(this.next.get(record))) {
      emit({ type: "turn_stop", byPerson: true });
    }
  }
  readTokens({ tokens, id, model }, { at, ref }) {
    if (!tokens) return;
    const { input, output, cached, thoughts, total } = tokens;
    const base = {
      id: optionalString(id) ?? `line:${ref.line}`,
      at,
      model: typeof model === "string" ? model : void 0
    };
    const isValid = areCounts([input, output, cached, thoughts]) && cached <= input;
    if (isValid && (total === void 0 || total === input + output + thoughts)) {
      if (!(input || output || thoughts)) return;
      const counts = { input: input - cached, read: cached, output: output + thoughts };
      recordUsage(this.session, { ...base, ...counts });
    } else if (Number.isSafeInteger(total) && total > 0) {
      recordUsage(this.session, { ...base, input: 0, read: 0, output: 0, unpriced: total });
    }
  }
};
var readLines = (file) => file.endsWith(".json") ? readDocument(file) : readChanges(file);
async function readDocument(file) {
  const { messages, ...details } = JSON.parse(await readFile(file, "utf8"));
  if (!Array.isArray(messages)) throw new Error("This file has no messages.");
  return { details, lines: messages.map((record, i) => ({ line: i + 1, record })), badLines: 0 };
}
async function readChanges(file) {
  const details = {};
  const messages = /* @__PURE__ */ new Map();
  let badLines = 0;
  for await (const { line, record } of readRecords(file)) {
    if (!record) badLines++;
    else if (record.type && record.id) {
      messages.set(record.id, { line: messages.get(record.id)?.line ?? line, record });
    } else Object.assign(details, record.sessionId ? record : record.$set);
  }
  return { details, lines: [...messages.values()], badLines };
}
async function readPromptLog(folder) {
  try {
    const entries = JSON.parse(await readFile(join2(folder, "logs.json"), "utf8"));
    const typed = entries.filter((entry2) => entry2.type === "user").map((entry2) => ({
      session: String(entry2.sessionId),
      at: Date.parse(entry2.timestamp),
      text: String(entry2.message).trim()
    })).sort((a, b) => a.at - b.at);
    return Map.groupBy(typed, (prompt) => prompt.session);
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
function textOf3(content) {
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.map((part) => part?.text ?? "").join("") : "";
}
var firstText = (content) => (Array.isArray(content) ? content[0]?.text ?? "" : textOf3(content)).trim();
var isCancelLine = (record) => record?.type === "info" && textOf3(record.content) === "Request cancelled.";

// src/logs/grok.ts
import { readFile as readFile2 } from "node:fs/promises";
import { basename as basename4, dirname as dirname3, join as join3 } from "node:path";
var BY_PERSON = /* @__PURE__ */ new Set(["mid_turn_abort", "permission_rejected", "permission_cancelled"]);
async function readGrok(file) {
  const folder = dirname3(file);
  const summary = await readFile2(join3(folder, "summary.json"), "utf8").then(JSON.parse).catch(() => void 0);
  const { cancels, isSubagent: isSubagent2 } = await readTurns(join3(folder, "events.jsonl"));
  const reader = new GrokReader(file, cancels);
  reader.session.project = summary?.info?.cwd;
  reader.session.kind = isSubagent2 ? "subagent" : kindOf2(summary?.session_kind);
  if (!summary) reader.session.unreadable = "This log has no session details.";
  return readLog(reader);
}
function kindOf2(sessionKind) {
  if (!sessionKind || sessionKind === "fork") return "main";
  return sessionKind === "headless" ? "automatic" : "subagent";
}
async function readTurns(file) {
  const cancels = [];
  let isSubagent2 = false;
  for await (const { record } of readRecords(file)) {
    if (record?.type === "turn_ended" && record.outcome === "cancelled") {
      const byPerson = BY_PERSON.has(record.cancellation_category);
      cancels.push({ at: Date.parse(record.ts), byPerson });
    }
    const relationship = record?.type === "turn_started" && record.session_relationship;
    if (relationship && relationship !== "primary") isSubagent2 = true;
  }
  return { cancels, isSubagent: isSubagent2 };
}
var GrokReader = class extends LogReader {
  cancels;
  tools = /* @__PURE__ */ new Map();
  /** A command after ! goes to the terminal, not to the agent, but Grok saves it as a turn. */
  isShellTurn = false;
  answer = "";
  /** One message can arrive in several parts with the same prompt number. */
  message;
  constructor(file, cancels) {
    super(file, newSession({ id: basename4(dirname3(file)), agent: "grok", surface: "terminal" }));
    this.cancels = cancels;
  }
  add({ params }, line) {
    const update = params?.update ?? {};
    const at = params?._meta?.agentTimestampMs;
    if (typeof at !== "number") return;
    const moment2 = this.momentOf(at, line);
    if (update.sessionUpdate === "user_message_chunk") return this.readUser(update, moment2);
    if (this.isShellTurn) {
      this.isShellTurn = update.sessionUpdate !== "turn_completed";
      return;
    }
    this.message = void 0;
    this.readUpdate(update, moment2, params._meta.streamStartMs);
  }
  readUpdate(update, moment2, streamStart) {
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        this.answer += update.content?.text ?? "";
        if (update.content?.text?.trim()) this.emit(moment2, { type: "agent" });
        return;
      case "tool_call":
        return this.readToolCall(update, moment2, `${this.file}|${streamStart}`);
      case "tool_call_update":
        return this.readToolUpdate(update, moment2);
      case "turn_completed":
        return this.readTurnEnd(update, moment2);
      case "auto_compact_completed":
        return this.emit(moment2, { type: "compacted", manual: false });
    }
  }
  readUser(update, moment2) {
    this.isShellTurn = !!update.content?._meta?.bash_command;
    this.answer = "";
    const text = update.content?.text ?? "";
    const { syntheticPrompt, promptIndex } = update._meta ?? {};
    if (syntheticPrompt || promptIndex === void 0) return this.emit(moment2, { type: "auto" });
    if (this.message?.prompt === promptIndex) {
      this.message.event.text += text;
      return;
    }
    const event = { ...moment2, type: "human", text, queued: false };
    this.message = { event, prompt: promptIndex };
    this.session.events.push(event);
  }
  readToolCall(update, moment2, batch) {
    const id = update.toolCallId;
    const tool = update._meta?.["x.ai/tool"];
    const name = tool?.name ?? update.title;
    if (!id || !this.tools.has(id)) {
      const server = tool?.mcpServerName;
      recordCall(this.session, { id, name, line: moment2.ref.line, server });
    }
    if (name === "skill" && typeof update.rawInput?.name === "string") {
      this.session.skillsUsed.add(update.rawInput.name);
    }
    this.tools.set(id, { tool: TOOL_NAMES[name] ?? String(name), batch });
    this.answer = "";
    this.emit(moment2, { type: "agent" });
  }
  readToolUpdate(update, moment2) {
    if (update._meta?.toolNotRun !== "rejected") return;
    const unknown = { tool: "", batch: `${this.file}:${moment2.ref.line}` };
    this.emit(moment2, { type: "refused", ...this.tools.get(update.toolCallId) ?? unknown });
  }
  readTurnEnd(update, moment2) {
    if (update.stop_reason === "end_turn") {
      return this.emit(moment2, { type: "turn_end", lastText: this.answer });
    }
    const cancel = this.cancels.findLast(({ at }) => at <= moment2.at);
    const byPerson = update.stop_reason === "cancelled" && !!cancel?.byPerson;
    this.emit(moment2, { type: "turn_stop", byPerson });
  }
};

// src/logs/opencode-answer.ts
var REFUSED3 = "The user rejected permission to use this specific tool call";
var hasText = (part) => part.type === "text" && !!part.text?.trim();
function recordTools(session, parts, describe) {
  for (const part of parts) {
    if (part.type !== "tool") continue;
    const tool = describe(part);
    recordCall(session, tool);
    const isSkill = tool.name === "skill" && part.status === "completed";
    if (isSkill && typeof part.skill === "string") session.skillsUsed.add(part.skill);
  }
}
function addAnswer({ events }, answer, refusedTool) {
  const { ref, parts, created } = answer;
  const work = parts.find((part) => part.type === "tool" || hasText(part));
  if (work) {
    const at = (work.type === "tool" ? work.start : work.end) ?? answer.startFallback;
    events.push({ at, ref, type: "agent" });
  }
  for (const part of parts) {
    const tool = part.type === "tool" && part.status === "error" ? refusedTool(part) : void 0;
    if (tool === void 0) continue;
    const at = part.end ?? answer.completed ?? created;
    events.push({ at, ref, type: "refused", tool, batch: answer.id });
  }
  const end = endOf(answer);
  if (end) events.push({ at: answer.completed ?? answer.endFallback, ref, ...end });
}
function endOf(answer) {
  const { stopped, finish, completed, hasError, parts } = answer;
  if (stopped) return { type: "turn_stop", byPerson: stopped.byPerson };
  if (finish === "stop" && completed && !hasError) {
    const text = parts.filter(hasText).map((part) => part.text);
    return { type: "turn_end", lastText: text.join("\n") };
  }
  const isCut = finish && !["tool-calls", "unknown"].includes(finish);
  if (hasError || !completed || isCut) return { type: "turn_stop", byPerson: false };
}
function recordTokens(session, message, isReasoningApart = false) {
  if (!message.tokens || !Number.isFinite(message.created)) return;
  const saved = JSON.parse(message.tokens);
  const { input, output, reasoning = 0, cache } = saved;
  const read = cache?.read;
  const write = cache?.write;
  const base = {
    // A fork copies the answers with new ids but with the same times.
    id: `at:${message.created}`,
    at: message.created,
    model: typeof message.model === "string" ? message.model : void 0
  };
  const sum2 = input + output + read + write;
  const total = saved.total ?? (isReasoningApart ? sum2 + reasoning : void 0);
  const answer = outputWithReasoning({ sum: sum2, output, reasoning, total });
  if (areCounts([input, output, read, write, reasoning]) && answer !== void 0) {
    if (sum2 || total)
      recordUsage(session, { ...base, input, output: answer, read, unpriced: write });
  } else if (Number.isSafeInteger(total) && total > 0) {
    recordUsage(session, { ...base, input: 0, output: 0, read: 0, unpriced: total });
  }
}
function outputWithReasoning({ sum: sum2, output, reasoning, total }) {
  if (total === sum2 + reasoning) return output + reasoning;
  if (total === sum2 || total === void 0) return output;
}

// src/logs/opencode-v1.ts
var SESSIONS = "select id, parent_id, directory, version, permission from session order by id";
var MESSAGES = `
  select
    rowid as line,
    id,
    json_extract(data, '$.role') as role,
    json_extract(data, '$.time.created') as created,
    json_extract(data, '$.time.completed') as completed,
    json_extract(data, '$.finish') as finish,
    json_extract(data, '$.error.name') as error,
    json_extract(data, '$.modelID') as model,
    case when json_type(data, '$.tokens') = 'object' then json_extract(data, '$.tokens') end as tokens,
    json_type(data, '$.summary') = 'true' as summary,
    json_extract(data, '$.parentID') as parent
  from message
  where session_id = ?
  order by rowid`;
var PARTS = `
  select
    id,
    json_extract(data, '$.type') as type,
    json_extract(data, '$.text') as text,
    json_extract(data, '$.synthetic') as synthetic,
    json_extract(data, '$.auto') as auto,
    json_extract(data, '$.tool') as tool,
    json_extract(data, '$.state.input.name') as skill,
    json_extract(data, '$.state.metadata.mcpServerName') as server,
    json_extract(data, '$.state.status') as status,
    json_extract(data, '$.state.error') as error,
    coalesce(json_extract(data, '$.time.start'), json_extract(data, '$.state.time.start')) as start,
    coalesce(json_extract(data, '$.time.end'), json_extract(data, '$.state.time.end')) as end
  from part
  where message_id = ?
  order by id`;
function readFirstVersion(db, file) {
  const messagesOf = db.prepare(MESSAGES);
  const partsOf2 = db.prepare(PARTS);
  return db.prepare(SESSIONS).all().map((row) => {
    const session = newSession({
      id: row.id,
      agent: "opencode",
      project: row.directory,
      version: row.version,
      kind: kindOf3(row),
      parent: row.parent_id ?? void 0
    });
    const messages = messagesOf.all(row.id);
    const chat = new Chat(
      session,
      `${file}#${row.id}`,
      messages,
      (id) => partsOf2.all(id)
    );
    chat.read();
    return session;
  });
}
function kindOf3(row) {
  if (row.parent_id) return "subagent";
  return isScript(row.permission) ? "automatic" : "main";
}
function isScript(permission) {
  if (!permission) return false;
  const rules = JSON.parse(permission);
  return Array.isArray(rules) && rules.some((rule) => rule?.permission === "question" && rule.action === "deny");
}
var Chat = class {
  session;
  file;
  messages;
  partsOf;
  prompts;
  answers;
  summarized;
  constructor(session, file, messages, partsOf2) {
    this.session = session;
    this.file = file;
    this.messages = messages;
    this.partsOf = partsOf2;
    this.prompts = new Map(
      messages.filter((m) => m.role === "user").map((m) => [m.id, partsOf2(m.id)])
    );
    const isShell = (id) => !!id && this.prompts.get(id)?.some(isShellCommand);
    this.answers = messages.filter((m) => m.role === "assistant" && !isShell(m.parent));
    this.summarized = new Set(
      this.answers.filter((a) => a.summary && a.completed && !a.error).map((a) => a.parent)
    );
  }
  read() {
    const answers = new Set(this.answers);
    for (const message of this.messages) {
      if (message.role === "user" && this.session.kind === "main") this.readPrompt(message);
      if (answers.has(message)) this.readAnswer(message);
    }
    this.session.events.sort((a, b) => a.at - b.at);
  }
  readPrompt(message) {
    const { events } = this.session;
    const parts = this.prompts.get(message.id);
    const moment2 = { at: message.created, ref: { file: this.file, line: message.line } };
    const compaction = parts.find((part) => part.type === "compaction");
    if (compaction) {
      if (this.summarized.has(message.id)) {
        events.push({ ...moment2, type: "compacted", manual: !compaction.auto });
      }
      return;
    }
    const text = parts.filter((part) => part.type === "text" && !part.synthetic).map((part) => part.text ?? "").join("\n").trim();
    if (text) events.push({ ...moment2, type: "human", text, queued: this.isQueued(message) });
    else events.push({ ...moment2, type: "auto" });
  }
  /** True when the agent was still working on another message. */
  isQueued({ id, created }) {
    return this.answers.some(
      (a) => a.parent !== id && a.created <= created && !!a.completed && created < a.completed
    );
  }
  readAnswer(message) {
    recordTokens(this.session, message);
    const parts = this.partsOf(message.id);
    recordTools(this.session, parts, (tool) => ({
      // The part id stays unique even when the provider's callID was redacted.
      id: tool.id,
      name: tool.tool,
      line: message.line,
      server: tool.server
    }));
    if (this.session.kind !== "main" || message.summary) return;
    const lastPart = Math.max(message.created, ...parts.map((p) => p.end ?? p.start ?? 0));
    addAnswer(
      this.session,
      {
        ...message,
        ref: { file: this.file, line: message.line },
        parts,
        hasError: !!message.error,
        stopped: message.error === "MessageAbortedError" ? { byPerson: true } : void 0,
        startFallback: message.created,
        endFallback: lastPart
      },
      (tool) => tool.error?.startsWith(REFUSED3) ? tool.tool ?? "" : void 0
    );
  }
};
var isShellCommand = (part) => !!part.synthetic && !!part.text?.startsWith("The following tool was executed by the user");

// src/logs/opencode-v2.ts
var SESSIONS2 = "select id, parent_id, directory, version from session_v2 order by id";
var MESSAGE_FIELDS = `
    m.id,
    m.type,
    json_extract(m.data, '$.time.created') as created,
    json_extract(m.data, '$.time.completed') as completed,
    json_extract(m.data, '$.time.streamed') as streamed,
    case when m.type = 'user' then json_extract(m.data, '$.text') end as text,
    json_extract(m.data, '$.name') as name,
    json_extract(m.data, '$.model.id') as model,
    json_extract(m.data, '$.tokens') as tokens,
    json_extract(m.data, '$.finish') as finish,
    json_extract(m.data, '$.error.type') as error,
    json_extract(m.data, '$.status') as status,
    json_extract(m.data, '$.reason') as reason,
    json_extract(m.data, '$.outcome') as outcome`;
var MESSAGES2 = `
  select m.rowid as line, ${MESSAGE_FIELDS}
  from session_message m
  where m.session_id = ?
  order by m.seq`;
var MESSAGES_AFTER_UPGRADE = `
  select m.rowid + (select coalesce(max(rowid), 0) from message) as line, ${MESSAGE_FIELDS}
  from session_message m
  where m.session_id = ?
    and not exists (select 1 from message old where old.id = m.id)
    and (
      m.type not in ('synthetic', 'system')
      or m.time_created > (
        select coalesce(max(old.time_created), 0) from message old where old.session_id = m.session_id
      )
    )
  order by m.seq`;
var partsFrom = (rows) => `
  select
    json_extract(data, '$.type') as type,
    json_extract(data, '$.id') as id,
    json_extract(data, '$.name') as name,
    case when json_extract(data, '$.type') = 'text' then json_extract(data, '$.text') end as text,
    coalesce(
      json_extract(data, '$.state.metadata.name'),
      json_extract(data, '$.state.input.id'),
      json_extract(data, '$.state.input.name')
    ) as skill,
    json_extract(data, '$.state.status') as status,
    json_extract(data, '$.state.error.type') as error,
    json_extract(data, '$.state.error.message') as message,
    json_extract(data, '$.time.created') as start,
    coalesce(json_extract(data, '$.time.completed'), updated) as end
  from (${rows})`;
var PARTS2 = partsFrom(
  "select data, time_updated as updated from session_part where message_id = ? order by ordinal"
);
var PARTS_IN_MESSAGE = partsFrom(
  "select value as data, null as updated from session_message, json_each(session_message.data, '$.content') where session_message.id = ?"
);
function addSecondVersion(db, file, oldSessions, tables) {
  const messagesOf = db.prepare(tables.has("message") ? MESSAGES_AFTER_UPGRADE : MESSAGES2);
  const ownParts = tables.has("session_part") ? db.prepare(PARTS2) : void 0;
  const partsInMessage = db.prepare(PARTS_IN_MESSAGE);
  const partsOf2 = (id) => {
    const parts = ownParts?.all(id) ?? [];
    return parts.length ? parts : partsInMessage.all(id);
  };
  const sessions = new Map(oldSessions.map((session) => [session.id, session]));
  for (const row of db.prepare(SESSIONS2).all()) {
    const session = sessions.get(row.id) ?? newSession({
      id: row.id,
      agent: "opencode",
      project: row.directory,
      version: row.version,
      kind: row.parent_id ? "subagent" : "main",
      parent: row.parent_id ?? void 0
    });
    sessions.set(row.id, session);
    const messages = messagesOf.all(row.id);
    readMessages(session, `${file}#${row.id}`, messages, partsOf2);
  }
  return [...sessions.values()];
}
function readMessages(session, file, messages, partsOf2) {
  let answer;
  for (const [i, message] of messages.entries()) {
    const ref = { file, line: message.line };
    if (message.type === "skill" && message.name) session.skillsUsed.add(message.name);
    if (message.type === "compaction") readCompaction(session, message, ref);
    if (message.type === "assistant") {
      const byPerson = isStoppedByPerson(message, messages.slice(i + 1));
      readAnswer(session, message, { ref, parts: partsOf2(message.id), byPerson });
      answer = message;
    }
    if (session.kind === "main") readPersonAndApp(session, message, { ref, answer });
    if (message.type === "user" || message.type === "idle") answer = void 0;
  }
  session.events.sort((a, b) => a.at - b.at);
}
function readCompaction(session, message, ref) {
  recordTokens(session, message, true);
  if (session.kind !== "main" || message.status !== "completed") return;
  const manual = message.reason === "manual";
  session.events.push({ at: message.created, ref, type: "compacted", manual });
}
function readPersonAndApp({ events }, message, { ref, answer }) {
  const moment2 = { at: message.created, ref };
  if (message.type === "synthetic") events.push({ ...moment2, type: "auto" });
  if (message.type === "user") {
    const text = message.text?.trim();
    if (text) events.push({ ...moment2, type: "human", text, queued: isQueued(message, answer) });
    else events.push({ ...moment2, type: "auto" });
  }
  const isStop = message.type === "idle" && message.outcome === "interrupted";
  if (isStop && answer && !answer.error) {
    events.push({ ...moment2, type: "turn_stop", byPerson: true });
  }
}
function isQueued(message, answer) {
  if (!answer) return false;
  const answeredAt = answer.completed ?? answer.created;
  return answer.finish === "tool-calls" || message.created - answeredAt < 1e3;
}
function isStoppedByPerson(message, later) {
  if (message.error !== "aborted") return false;
  const next = later.find(({ type }) => ["idle", "user", "assistant"].includes(type));
  if (next?.type === "idle") return next.outcome === "interrupted";
  return !message.streamed && message.finish !== "error";
}
function readAnswer(session, message, { ref, parts, byPerson }) {
  recordTokens(session, message, message.streamed !== null);
  recordTools(session, parts, (tool) => ({
    // A fork copies the calls with their ids and times.
    id: `${tool.id}:${tool.start}`,
    name: tool.name,
    line: message.line
  }));
  if (session.kind !== "main") return;
  addAnswer(
    session,
    {
      ...message,
      ref,
      parts,
      hasError: !!message.error,
      stopped: message.error === "aborted" ? { byPerson } : void 0,
      startFallback: message.completed ?? message.created,
      endFallback: message.created
    },
    (tool) => {
      if (!isRefused(tool)) return;
      return tool.name === "question" ? "AskUserQuestion" : tool.name ?? "";
    }
  );
}
function isRefused({ name, error, message = "" }) {
  if (error === "aborted") {
    const isClosedQuestion = name === "question" && !message.startsWith("Tool execution interrupted");
    return message === "The user declined this tool call" || isClosedQuestion;
  }
  if (error === "permission.rejected") {
    return !/^(Permission |This non-interactive run )/.test(message);
  }
  return message.startsWith(REFUSED3);
}

// src/logs/opencode.ts
async function readOpencode(file) {
  const db = await openDatabase(file);
  try {
    db.exec("PRAGMA busy_timeout = 3000");
    db.exec("BEGIN");
    const rows = db.prepare("select name from sqlite_master where type = 'table'").all();
    const tables = new Set(rows.map((row) => String(row.name)));
    if (!tables.has("session_v2")) return readFirstVersion(db, file);
    const hasFirstVersion = tables.has("message") && tables.has("session");
    return addSecondVersion(db, file, hasFirstVersion ? readFirstVersion(db, file) : [], tables);
  } finally {
    db.close();
  }
}
async function openDatabase(file) {
  const { emitWarning } = process;
  process.emitWarning = () => {
  };
  try {
    const { DatabaseSync } = await import("node:sqlite");
    return new DatabaseSync(file, { readOnly: true });
  } finally {
    process.emitWarning = emitWarning;
  }
}

// src/logs/load.ts
var SOURCES = {
  claude: {
    folders: ["projects"],
    isSession: (name) => name.endsWith(".jsonl"),
    read: readClaude
  },
  codex: {
    folders: ["sessions", "archived_sessions"],
    isSession: (name) => /^rollout-.*\.jsonl(\.zst)?$/.test(name),
    read: readCodex
  },
  opencode: {
    folders: ["."],
    isSession: (name) => /^opencode(-[\w-]+)?\.db$/.test(name),
    read: readOpencode,
    isFlat: true
  },
  gemini: {
    folders: ["tmp"],
    isSession: (name) => /^session-.*\.jsonl?$/.test(name),
    read: readGemini
  },
  copilot: {
    folders: ["session-state"],
    isSession: (name) => name === "events.jsonl",
    read: readCopilot
  },
  grok: {
    folders: ["sessions"],
    isSession: (name) => name === "updates.jsonl",
    read: readGrok
  }
};
var WORKER_MEMORY = { maxYoungGenerationSizeMb: 4, maxOldGenerationSizeMb: 1024 };
var MAX_WORKERS = 5;
var MIN_BYTES_FOR_WORKER = 32 << 20;
async function loadSessions(roots, options = {}) {
  const { jobs, failed } = await findLogs(roots);
  const results = [];
  let done = 0;
  const onResult = (result) => {
    shareFileNames(result.sessions);
    results[result.index] = result;
    done++;
    options.onProgress?.(done, jobs.length);
  };
  const sizes = options.workerUrl && jobs.length > 1 ? await Promise.all(jobs.map(sizeOf)) : [];
  const workerCount = Math.min(
    MAX_WORKERS,
    availableParallelism(),
    jobs.length,
    Math.floor(sum(sizes) / MIN_BYTES_FOR_WORKER)
  );
  let remaining = jobs;
  if (options.workerUrl && workerCount > 1) {
    const queue = jobs.toSorted((a, b) => sizes[b.index] - sizes[a.index]);
    remaining = await readInWorkers(queue, onResult, {
      count: workerCount,
      url: options.workerUrl,
      memory: options.workerMemory ?? WORKER_MEMORY
    });
  }
  const readJob = createReader();
  for (const job of remaining) onResult(await readJob(job));
  for (const { index, error } of results) {
    if (error !== void 0) failed.push({ file: jobs[index].file, reason: error });
  }
  return { sessions: results.flatMap((result) => result.sessions), failed };
}
function answerJobs() {
  const readJob = createReader();
  parentPort.on("message", async (job) => {
    if (job) parentPort.postMessage(await readJob(job));
    else parentPort.close();
  });
}
function createReader() {
  const promptLogs = /* @__PURE__ */ new Map();
  return async ({ agent, file, index }) => {
    try {
      const sessions = [await SOURCES[agent].read(file, promptLogs)].flat();
      return { index, sessions };
    } catch (error) {
      return { index, sessions: [], error: error.message };
    }
  };
}
async function findLogs(roots) {
  const jobs = [];
  const failed = [];
  for (const agent of AGENT_IDS) {
    const source = SOURCES[agent];
    for (const name of source.folders) {
      const folder = join4(roots[agent], name);
      try {
        for (const file of await findFiles(folder, source)) {
          jobs.push({ agent, file, index: jobs.length });
        }
      } catch (error) {
        failed.push({ file: folder, reason: error.message });
      }
    }
  }
  return { jobs, failed };
}
async function findFiles(folder, { isSession, isFlat }) {
  try {
    const entries = await readdir(folder, { recursive: !isFlat, withFileTypes: true });
    return entries.filter((entry2) => entry2.isFile() && isSession(entry2.name)).map((entry2) => join4(entry2.parentPath, entry2.name)).sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
var sizeOf = ({ file }) => stat(file).then(
  ({ size }) => size,
  () => 0
);
function shareFileNames(sessions) {
  for (const { events } of sessions) {
    const file = events[0]?.ref.file;
    for (const { ref } of events) if (ref.file === file) ref.file = file;
  }
}
async function readInWorkers(queue, onResult, { count: count2, url, memory }) {
  const tooBig = [];
  let next = 0;
  const runWorker = (onDone) => {
    const worker = new Worker(url, { resourceLimits: memory });
    let job;
    const sendNext = () => {
      job = queue[next++];
      worker.postMessage(job ?? null);
    };
    worker.on("message", (result) => {
      onResult(result);
      sendNext();
    });
    worker.on("error", () => {
      if (job) tooBig.push(job);
    });
    worker.on("exit", () => job ? runWorker(onDone) : onDone());
    sendNext();
  };
  await Promise.all(Array.from({ length: count2 }, () => new Promise(runWorker)));
  return tooBig;
}

// src/logs/typed-history.ts
import { join as join5 } from "node:path";

// src/shared/sessions.ts
var isHuman = (event) => event.type === "human";
var humanMessages = (session) => session.events.filter(isHuman);
var isReadable = (session) => session.kind === "main" && !session.unreadable;
var isTalk = (session) => isReadable(session) && session.events.some(isHuman);
var messageKey = (agent, message) => `${agent}|${message.at}|${message.text.slice(0, 200)}`;
function startOf(session) {
  if (session.agent === "codex") return `codex|${session.forkedFrom ?? session.id}`;
  const first = session.events.find(isHuman);
  return first && messageKey(session.agent, first);
}
var continuedChats = (sessions) => new Set(
  sessions.filter((s) => s.forkedFrom && s.kind === "main" && s.events.some(isHuman)).map((s) => `${s.agent}|${s.forkedFrom}`)
);

// src/logs/typed-history.ts
var HISTORY = {
  claude: (r) => ({ at: r.timestamp, text: r.display, chat: r.sessionId, project: r.project }),
  codex: (r) => ({ at: r.ts * 1e3, text: r.text, chat: r.session_id })
};
var HISTORY_AGENTS = Object.keys(HISTORY);
var SAME_MOMENT = 5e3;
async function promptsOf(roots, sessions, failed = []) {
  const histories = HISTORY_AGENTS.map(
    (agent) => readHistory(agent, join5(roots[agent], "history.jsonl"), failed)
  );
  const history = (await Promise.all(histories)).flat();
  const folders = /* @__PURE__ */ new Map();
  for (const { agent, id, project } of sessions) {
    if (optionalString(project)) folders.set(`${agent}|${id}`, project);
  }
  for (const prompt of history) {
    prompt.project ??= folders.get(`${prompt.agent}|${prompt.chat}`);
  }
  return [...history, ...onlyInSessions(history, sessions)].filter((prompt) => prompt.text.trim() && !isCommand(prompt.text)).sort((a, b) => a.at - b.at);
}
async function readHistory(agent, file, failed) {
  const prompts = [];
  try {
    for await (const { record } of readRecords(file)) {
      if (!record) continue;
      const { at, text, chat, project } = HISTORY[agent](record);
      if (typeof at !== "number" || !(at > 0) || typeof text !== "string") continue;
      prompts.push({
        at,
        agent,
        text,
        chat: optionalString(chat),
        project: optionalString(project)
      });
    }
  } catch (error) {
    const { code, message } = error;
    if (code !== "ENOENT") failed.push({ file, reason: message });
  }
  return prompts;
}
var withoutMarks = (text) => text.replace(/\[(?:Pasted text|Image|\.\.\.Truncated text) #\d+[^\]]*\]/g, " ").trim();
var isCommand = (text) => text.startsWith("!") || /^\/[\w:.-]+(?:\s|$)/.test(text);
var startOfText = (text) => withoutMarks(text).slice(0, 30);
var isSameMoment = (a, b) => Math.abs(a.at - b.at) <= SAME_MOMENT;
function onlyInSessions(history, sessions) {
  const byChat = Map.groupBy(history, (p) => `${p.agent}|${p.chat}`);
  const byText = Map.groupBy(history, (p) => `${p.agent}|${startOfText(p.text)}`);
  const isNew = firstTime();
  const isInOtherChat = (agent, message) => byText.get(`${agent}|${startOfText(message.text)}`)?.some((prompt) => isSameMoment(prompt, message));
  return sessions.filter(isReadable).flatMap((session) => {
    const { agent, id: chat } = session;
    const unmatched = [...byChat.get(`${agent}|${chat}`) ?? []];
    return humanMessages(session).filter((message) => {
      if (!isNew(messageKey(agent, message))) return false;
      return !removeMatch(unmatched, message) && !isInOtherChat(agent, message);
    }).map(({ at, text }) => {
      const project = optionalString(session.project);
      return { at, agent, text, chat, project, saved: true };
    });
  });
}
function removeMatch(prompts, message) {
  const text = startOfText(message.text);
  let match = prompts.findIndex((prompt) => startOfText(prompt.text) === text);
  if (match < 0) match = prompts.findIndex((prompt) => isSameMoment(prompt, message));
  if (match < 0) return false;
  prompts.splice(match, 1);
  return true;
}

// src/shared/time.ts
var DAY_MS = 864e5;
var MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
var SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3));
function dayNumber(at) {
  const date2 = new Date(at);
  return Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate()) / DAY_MS;
}
var localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// src/reports/facts.ts
function cardFacts(review) {
  const { agent, silence, fights } = review;
  return {
    agent,
    conversations: review.conversations,
    type: review.status.type,
    yourReply: review.you.median,
    agentReply: review.agentTimes.median,
    silence: silence?.repliedAt ? silence.repliedAt - silence.saidAt : void 0,
    fights: fights.stopped + fights.refused,
    forgot: AGENTS[agent].logsForgetting ? review.forgot.total : void 0,
    leftOnRead: review.unanswered.length
  };
}
var SHARED_FROM_YEAR = [
  "year",
  "length",
  "today",
  "prompts",
  "words",
  "chats",
  "days",
  "main",
  "active",
  "streak",
  "gap",
  "busiest",
  "hours",
  "agents",
  "eras"
];
function pick(source, keys) {
  return Object.fromEntries(keys.map((key) => [key, source[key]]));
}
var yearFacts = (year) => ({
  ...pick(year, SHARED_FROM_YEAR),
  ...pick(year.said, ["checked", "nice", "swear"]),
  late: year.late.prompts,
  type: year.label.type
});
function yearNumbers(year) {
  const facts = yearFacts(year);
  const dateOf = (day) => new Date(Date.UTC(facts.year, 0, 1 + day)).toISOString().slice(0, 10);
  const datesOf = ({ days, from, to }) => ({ days, from: dateOf(from), to: dateOf(to) });
  return {
    year: facts.year,
    until: dateOf(facts.today),
    messages: facts.prompts,
    words: facts.words,
    chats: facts.chats,
    activeDays: facts.active,
    longestStreak: datesOf(facts.streak),
    longestBreak: facts.gap && datesOf(facts.gap),
    busiestDay: { date: dateOf(facts.busiest.day), messages: facts.busiest.prompts },
    messagesByHour: facts.hours,
    afterMidnight: facts.late,
    agents: facts.agents.map(({ agent, prompts }) => ({ agent, messages: prompts })),
    mainAgent: facts.eras.map(({ agent, from, to }) => ({
      agent,
      from: MONTHS[from],
      to: MONTHS[to]
    })),
    checkedForWords: facts.checked,
    withPleaseOrThanks: facts.nice,
    withSwearing: facts.swear,
    type: facts.type
  };
}
function billFacts({ all, agents }) {
  const { since, until, total, subagents, crew, tools, servers } = all;
  return {
    since,
    until,
    usd: total.usd,
    tokens: total.tokens,
    cached: total.cached,
    /** The part of the tokens that has a known price. */
    priced: total.priced,
    subagents: crew.subagents,
    subagentUsd: subagents.usd,
    atOnce: crew.peak,
    toolRequests: tools,
    mcpServers: servers.length,
    mcpRequests: sum(servers.map(({ count: count2 }) => count2)),
    agents: Object.entries(agents).map(([agent, bill]) => ({
      agent,
      since: bill.since,
      until: bill.until,
      ...pick(bill.total, ["usd", "tokens", "priced"])
    }))
  };
}
function billNumbers(bills) {
  const { since, until, priced, ...facts } = billFacts(bills);
  const cents = (usd) => Math.round(usd * 100) / 100;
  const dateOf = (at) => new Date(at).toISOString().slice(0, 10);
  return {
    from: dateOf(since),
    until: dateOf(until),
    ...facts,
    usd: cents(facts.usd),
    unpriced: facts.tokens - priced,
    subagentUsd: cents(facts.subagentUsd),
    agents: facts.agents.map(({ since: since2, until: until2, usd, priced: priced2, ...agent }) => ({
      ...agent,
      unpriced: agent.tokens - priced2,
      from: dateOf(since2),
      until: dateOf(until2),
      usd: cents(usd)
    })),
    pricesFrom: bills.rates
  };
}

// src/reports/review.ts
import { homedir as homedir2 } from "node:os";
import { basename as basename6, sep } from "node:path";

// src/logs/retention.ts
import { readFile as readFile3 } from "node:fs/promises";
import { join as join6 } from "node:path";
var HOURS = { h: 1, d: 24, w: 24 * 7 };
async function readRetention(roots) {
  const [claude, gemini] = await Promise.all([
    readSettings(roots.claude),
    readSettings(roots.gemini)
  ]);
  return { ...entry("claude", claudeDays(claude)), ...entry("gemini", geminiDays(gemini)) };
}
var entry = (agent, days) => days === void 0 ? {} : { [agent]: days };
async function readSettings(root) {
  try {
    const settings = JSON.parse(await readFile3(join6(root, "settings.json"), "utf8"));
    return settings && typeof settings === "object" ? settings : void 0;
  } catch (error) {
    return error.code === "ENOENT" ? {} : void 0;
  }
}
function claudeDays(settings) {
  if (!settings) return;
  const days = settings.cleanupPeriodDays ?? AGENTS.claude.cleanup.days;
  return typeof days === "number" && days > 0 ? days : void 0;
}
function geminiDays(settings) {
  if (!settings) return;
  const { enabled = true, maxAge } = settings.general?.sessionRetention ?? {};
  if (!enabled) return;
  if (maxAge === void 0) return AGENTS.gemini.cleanup.days;
  const [, amount, unit] = /^(\d+)([hdw])$/.exec(String(maxAge)) ?? [];
  return amount && unit ? Number(amount) * HOURS[unit] / 24 : void 0;
}

// src/metrics/activity.ts
import { basename as basename5 } from "node:path";

// src/metrics/fights.ts
function measureFights(sessions, now) {
  const measured = { fights: [], forgot: [], walkedOut: [] };
  const stops = /* @__PURE__ */ new Map();
  const isNew = firstTime();
  const continued = continuedChats(sessions);
  for (const session of sessions.filter(isTalk)) {
    const isContinued = continued.has(`${session.agent}|${session.id}`);
    const chat = new ChatFights(session.agent, isContinued, { measured, stops, isNew });
    for (const event of session.events) chat.add(event);
  }
  for (const { at, ref, agent, isContinued } of stops.values()) {
    if (!isContinued && now - at >= DAY_MS) measured.walkedOut.push({ at, ref, agent });
  }
  return measured;
}
var ChatFights = class {
  agent;
  /** True when another chat goes on where this one ends. */
  isContinued;
  shared;
  /** Refusing an action can also write a stop. Both records are one moment. */
  justRefused = false;
  lastStop;
  constructor(agent, isContinued, shared) {
    this.agent = agent;
    this.isContinued = isContinued;
    this.shared = shared;
  }
  add(event) {
    if (event.type === "auto") return;
    const moment2 = { at: event.at, ref: event.ref, agent: this.agent };
    if (event.type === "compacted") return this.addForgotten(moment2, event.manual);
    if (this.lastStop) this.lastStop.isContinued = true;
    this.lastStop = void 0;
    if (event.type === "refused") return this.addRefusal(moment2, event);
    if (event.type === "turn_stop" && event.byPerson) this.addStop(moment2);
    this.justRefused = false;
  }
  addForgotten(moment2, manual) {
    const { measured, isNew } = this.shared;
    if (isNew(`forgot|${moment2.agent}|${moment2.at}`)) measured.forgot.push({ ...moment2, manual });
  }
  addRefusal(moment2, { tool, batch, wasRunning }) {
    const { measured, isNew } = this.shared;
    this.justRefused = true;
    if (tool === "AskUserQuestion") return;
    const isNewBatch = isNew(`refused|${batch}`);
    const isNewTime = isNew(`refused|${moment2.agent}|${moment2.at}`);
    if (!isNewBatch || !isNewTime) return;
    if (tool === "ExitPlanMode") measured.fights.push({ ...moment2, kind: "plan", tool });
    else if (wasRunning) measured.fights.push({ ...moment2, kind: "stopped", tool: "" });
    else measured.fights.push({ ...moment2, kind: "refused", tool });
  }
  addStop(moment2) {
    const { measured, stops, isNew } = this.shared;
    const key = `${moment2.agent}|${moment2.at}`;
    if (isNew(`stop|${key}`) && !this.justRefused) {
      measured.fights.push({ ...moment2, kind: "stopped", tool: "" });
    }
    if (!stops.has(key)) stops.set(key, { ...moment2, isContinued: this.isContinued });
    this.lastStop = stops.get(key);
  }
};

// src/metrics/style.ts
var MAX_WORD_COUNT_LENGTH = 2e3;
var MAX_REPEATED_LENGTH = 40;
var WORDS = {
  nice: ["please", "pls", "plz", "thanks", "thank you", "thx", "ty"],
  swear: [
    "wtf",
    "ffs",
    "fuck",
    "fucks",
    "fucker",
    "fucking",
    "fuckin",
    "fucked",
    "motherfucker",
    "motherfucking",
    "shit",
    "shitty",
    "bullshit",
    "crap",
    "bastard",
    "asshole",
    "dumbass",
    "damn",
    "goddamn",
    "stupid",
    "idiot",
    "idiotic"
  ],
  confused: [
    "i don't understand",
    "i do not understand",
    "i still don't understand",
    "i really don't understand",
    "i don't really understand",
    "i didn't understand",
    "i don't get it",
    "i don't follow",
    "i'm confused",
    "what do you mean"
  ]
};
var WORD_LISTS = Object.keys(WORDS);
var NOT_BEFORE = "(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}][./@_-])";
var NOT_AFTER = "(?![\\p{L}\\p{N}]|[./@_-][\\p{L}\\p{N}])";
var patternFor = (list2) => {
  const words = WORDS[list2].join("|").replaceAll("'", "'?");
  return new RegExp(`${NOT_BEFORE}(${words})${NOT_AFTER}`, "iu");
};
var PATTERNS = {
  nice: patternFor("nice"),
  swear: patternFor("swear"),
  confused: patternFor("confused")
};
var ownWords = (text) => text.replace(/```[\s\S]*?(```|$)/g, " ").replace(/^\s*>.*$/gm, " ").replace(/[‘’]/g, "'");
var normalize = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
var NO_SPACES = /[\u3005\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+/g;
var withSpaces = (text) => text.replace(NO_SPACES, (run) => `${" x".repeat(Math.ceil(run.length / 2))} `);
var countWords = (text) => withSpaces(text).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
function measureStyle(sessions, timeZone) {
  const style = {
    messages: 0,
    words: { nice: [], swear: [], confused: [] },
    repeated: [],
    hours: Array(24).fill(0),
    lengths: []
  };
  const hour = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone });
  const isNew = firstTime();
  const shortMessages = /* @__PURE__ */ new Map();
  for (const session of sessions.filter(isReadable)) {
    for (const message of humanMessages(session)) {
      if (!isNew(messageKey(session.agent, message))) continue;
      style.messages++;
      style.hours[Number(hour.format(message.at))]++;
      if (message.text.length <= MAX_WORD_COUNT_LENGTH) addWords(style, message);
      const short = shortText(message.text);
      if (short) increment(shortMessages, short);
    }
  }
  style.repeated = repeatedTexts(shortMessages);
  return style;
}
function addWords(style, { text, ref }) {
  const own = ownWords(text);
  for (const list2 of WORD_LISTS) {
    if (PATTERNS[list2].test(own)) style.words[list2].push(ref);
  }
  const words = normalize(withSpaces(own)).split(" ").filter(Boolean).length;
  if (words > 0 && !text.startsWith("/")) style.lengths.push(words);
}
function shortText(text) {
  if (text.length > MAX_REPEATED_LENGTH || text.startsWith("/")) return "";
  return normalize(text.replace(/\[Image #\d+\]/g, ""));
}
var repeatedTexts = (texts) => ranked(texts).filter(({ count: count2 }) => count2 > 1).map(({ name: text, count: count2 }) => ({ text, count: count2 }));

// src/metrics/activity.ts
var NO_FOLDER = "No folder recorded";
var SHOWN_WEEKS = 8;
var SHOWN_DAYS = 84;
var lengthsOf = (words) => ({
  count: words.length,
  median: median(words)
});
var emptyLists = (length) => Array.from({ length }, () => []);
function activityOf(talks, now) {
  const names = projectNames(talks);
  const agents = [...new Set(talks.map((session) => session.agent))].map((agent) => ({
    agent,
    ...summarize(ofAgent(talks, agent), names, now)
  }));
  return {
    agents,
    all: agents.length > 1 ? summarize(talks, names, now) : void 0,
    zone: localTimeZone()
  };
}
var ofAgent = (talks, agent) => talks.filter((s) => s.agent === agent);
function projectNames(talks) {
  const names = /* @__PURE__ */ new Map();
  const isFree = firstTime();
  isFree(NO_FOLDER);
  for (const { project } of talks) {
    if (typeof project !== "string" || !project || names.has(project)) continue;
    const label = basename5(project.replaceAll("\\", "/")) || "/";
    let name = label;
    for (let number = 2; !isFree(name); number++) name = `${label} (${number})`;
    names.set(project, name);
  }
  return names;
}
function summarize(talks, names, now) {
  const summary = new Summary(names, now);
  for (const session of talks) summary.addSession(session);
  return { ...summary.result(), stops: stopsByHour(talks, summary.isKnownTime, now) };
}
function stopsByHour(talks, isIncluded, now) {
  const stops = Array(24).fill(0);
  for (const { kind, at } of measureFights(talks, now).fights) {
    if (kind === "stopped" && isIncluded(at)) stops[new Date(at).getHours()]++;
  }
  return stops;
}
var Summary = class {
  names;
  now;
  today;
  isNewPrompt = firstTime();
  isNewSkill = firstTime();
  chats = /* @__PURE__ */ new Set();
  projects = /* @__PURE__ */ new Map();
  prompts = 0;
  promptsByDay = /* @__PURE__ */ new Map();
  /** Word counts of the prompts in each hour of the day, and in each of the last weeks. */
  hours = emptyLists(24);
  weeks = emptyLists(SHOWN_WEEKS);
  skills = /* @__PURE__ */ new Map();
  constructor(names, now) {
    this.names = names;
    this.now = now;
    this.today = dayNumber(now);
  }
  isKnownTime = (at) => at > 0 && at <= this.now;
  addSession(session) {
    const chat = startOf(session);
    const project = this.projectFor(session.project);
    this.chats.add(chat);
    project.chats.add(chat);
    for (const message of humanMessages(session)) {
      if (!this.isKnownTime(message.at)) continue;
      if (!this.isNewPrompt(messageKey(session.agent, message))) continue;
      project.prompts++;
      this.addPrompt(message.at, countWords(message.text));
    }
    for (const skill of session.skillsUsed) {
      if (this.isNewSkill(`${chat}|${skill}`)) increment(this.skills, skill);
    }
  }
  result() {
    const { today, hours } = this;
    return {
      count: this.prompts,
      chats: this.chats.size,
      skills: ranked(this.skills),
      streak: streakOf(this.promptsByDay, today),
      median: median(hours.flat()),
      hours: hours.map(lengthsOf),
      daytime: lengthsOf(hours.slice(9, 18).flat()),
      night: lengthsOf(hours.slice(0, 5).flat()),
      weeks: this.weeks.map((words, i) => ({ first: today - 6 - i * 7, ...lengthsOf(words) })).reverse(),
      projects: [...this.projects].map(([name, { prompts, chats }]) => ({ name, prompts, sessions: chats.size })).sort((a, b) => b.prompts - a.prompts)
    };
  }
  projectFor(path = "") {
    const name = this.names.get(path) ?? NO_FOLDER;
    const project = this.projects.get(name) ?? { prompts: 0, chats: /* @__PURE__ */ new Set() };
    this.projects.set(name, project);
    return project;
  }
  addPrompt(at, words) {
    const day = dayNumber(at);
    this.prompts++;
    increment(this.promptsByDay, day);
    this.hours[new Date(at).getHours()].push(words);
    this.weeks[Math.floor((this.today - day) / 7)]?.push(words);
  }
};
function streakOf(promptsByDay, today) {
  const active = [...promptsByDay.keys()].sort((a, b) => a - b);
  let longest2 = 0;
  let end = today;
  let run = 0;
  let last = -Infinity;
  for (const day of active) {
    run = last + 1 === day ? run + 1 : 1;
    if (run >= longest2) {
      longest2 = run;
      end = day;
    }
    last = day;
  }
  const first = active[0] ?? today;
  const shownDays = Math.min(SHOWN_DAYS, today - first + 1);
  return {
    first,
    today,
    active: active.length,
    missed: today - first - active.length + Number(promptsByDay.has(today)),
    longest: longest2,
    end,
    current: last >= today - 1 ? run : 0,
    recent: Array.from(
      { length: shownDays },
      (_, i) => promptsByDay.get(today - shownDays + 1 + i) ?? 0
    )
  };
}

// src/metrics/pricing.ts
var RATES_FROM = "29 Dec 2026";
var RATES = [
  { models: ["claude-opus-5-5", "claude-opus-5-6"], input: 4, cacheRead: 0.2, output: 20 },
  {
    models: [
      "claude-opus-5",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "claude-opus-4-6",
      "claude-opus-4-5"
    ],
    input: 5,
    cacheRead: 0.5,
    output: 25
  },
  { models: ["claude-fable-5-2", "claude-mythos-5-2"], input: 8, cacheRead: 0.2, output: 40 },
  { models: ["claude-fable-5-1", "claude-mythos-5-1"], input: 10, cacheRead: 0.25, output: 50 },
  { models: ["claude-fable-5", "claude-mythos-5"], input: 10, cacheRead: 1, output: 50 },
  { models: ["claude-opus-4-1", "claude-opus-4"], input: 15, cacheRead: 1.5, output: 75 },
  { models: ["claude-sonnet-5-5", "claude-sonnet-5-6"], input: 2, cacheRead: 0.1, output: 10 },
  { models: ["claude-sonnet-5"], input: 2, cacheRead: 0.2, output: 10 },
  {
    models: ["claude-sonnet-4-6", "claude-sonnet-4-5", "claude-sonnet-4"],
    input: 3,
    cacheRead: 0.3,
    output: 15
  },
  { models: ["claude-haiku-4-5"], input: 1, cacheRead: 0.1, output: 5 },
  { models: ["gpt-6-astra"], input: 10, cacheRead: 1, output: 50 },
  { models: ["gpt-6.3-astra", "gpt-6.2-astra"], input: 8, cacheRead: 0.4, output: 40 },
  { models: ["gpt-6.2-sol", "gpt-6.1-sol"], input: 2, cacheRead: 0.1, output: 10 },
  { models: ["gpt-6-sol"], input: 2, cacheRead: 0.2, output: 10 },
  { models: ["gpt-6.1-terra"], input: 1, cacheRead: 0.05, output: 5 },
  { models: ["gpt-6-luna"], input: 0.1, cacheRead: 0.01, output: 0.5 },
  { models: ["gpt-5.5", "gpt-5.6-sol"], input: 5, cacheRead: 0.5, output: 30 },
  { models: ["gpt-5.6-terra"], input: 2, cacheRead: 0.2, output: 12 },
  { models: ["gpt-5.6-luna"], input: 0.2, cacheRead: 0.02, output: 1.2 },
  { models: ["gpt-5.4"], input: 2.5, cacheRead: 0.25, output: 15 },
  { models: ["gpt-5.4-mini"], input: 0.75, cacheRead: 0.075, output: 4.5 },
  { models: ["gpt-5.4-nano"], input: 0.2, cacheRead: 0.02, output: 1.25 },
  {
    models: ["gpt-5.3-codex", "gpt-5.2-codex", "gpt-5.2"],
    input: 1.75,
    cacheRead: 0.175,
    output: 14
  },
  { models: ["gpt-5.1"], input: 1.25, cacheRead: 0.125, output: 10 },
  { models: ["gemini-4-carbon"], input: 4, cacheRead: 0.2, output: 20 },
  { models: ["gemini-4-neon"], input: 3, cacheRead: 0.15, output: 15 },
  { models: ["gemini-helium", "gemini-4-hydrogen"], input: 1.5, cacheRead: 0.075, output: 7.5 },
  { models: ["gemini-3.8-flash", "gemini-3.6-flash"], input: 1.5, cacheRead: 0.15, output: 7.5 },
  {
    models: ["gemini-3.1-pro-preview", "gemini-3.1-pro-preview-customtools"],
    input: 2,
    cacheRead: 0.2,
    output: 12
  },
  { models: ["gemini-3-flash-preview"], input: 0.5, cacheRead: 0.05, output: 3 },
  { models: ["gemini-3.5-flash-lite"], input: 0.3, cacheRead: 0.03, output: 2.5 },
  { models: ["gemini-3.1-flash-lite"], input: 0.25, cacheRead: 0.025, output: 1.5 },
  { models: ["gemini-2.5-flash-lite"], input: 0.1, cacheRead: 0.01, output: 0.4 }
];
var rates = new Map(RATES.flatMap((rate) => rate.models.map((model) => [model, rate])));
var HAIKU_5_5 = "claude-haiku-5-5";
var haikuRate = (promptTokens) => promptTokens > 1e5 ? { models: [HAIKU_5_5], input: 0.5, cacheRead: 0.05, output: 2.5 } : { models: [HAIKU_5_5], input: 0.1, cacheRead: 0.01, output: 0.5 };
var HALF_PRICE = /^gemini-3\.[68]-flash$/;
var HALF_PRICE_UNTIL = Date.UTC(2027, 0, 1);
var FAST = /^(claude-(fable-5-2|mythos-5-2|opus-5|opus-5-5|opus-5-6)|gpt-6.*|gpt-5\.(1|2|4|4-mini|5|6-.*))$/;
function speedFactor(model, speed, isLong) {
  if (!speed || speed === "standard" || speed === "default") return 1;
  if (speed === "flex") return 0.5;
  const isFast = speed === "fast" || speed === "priority";
  const hasNoLongPrice = isLong && /^gpt-5\.[45]$/.test(model);
  if (!isFast || !FAST.test(model) || hasNoLongPrice) return;
  return model === "gpt-5.5" ? 2.5 : 2;
}
var US_ONLY = 1.1;
function longPromptLimit(model) {
  if (/^(gpt-6|gpt-5\.6-|gpt-5\.[45]$)/.test(model)) return 272e3;
  return model.startsWith("gemini-3.1-pro") ? 2e5 : Infinity;
}
function estimate(usage) {
  const { input, output, read, write5 = 0, write60 = 0, unpriced = 0 } = usage;
  const total = input + output + read + write5 + write60 + unpriced;
  const model = (usage.model ?? "").replace(/-\d{8}$/, "");
  const rate = model === HAIKU_5_5 ? haikuRate(total - output) : rates.get(model);
  const isLong = total - output > longPromptLimit(model);
  const speed = speedFactor(model, usage.speed, isLong);
  if (!rate || !speed) return { total, priced: 0, usd: 0 };
  const isHalfPrice = HALF_PRICE.test(model) && usage.at < HALF_PRICE_UNTIL;
  const factor = speed * (isHalfPrice ? 0.5 : 1) * (usage.isUsOnly ? US_ONLY : 1);
  const fresh = (input + 1.25 * write5 + 2 * write60) * rate.input;
  const prompt = (fresh + read * rate.cacheRead) * (isLong ? 2 : 1);
  const answer = output * rate.output * (isLong ? 1.5 : 1);
  return { total, priced: total - unpriced, usd: (prompt + answer) * factor / 1e6 };
}

// src/metrics/bill.ts
var YEAR_MS = 365 * DAY_MS;
var LONGEST_STEP = 5 * 6e4;
var LONG_CONTEXT = 2e5;
var SHOWN_CHATS = 5;
function billsOf(sessions, now) {
  const all = billOf(sessions, now);
  if (!all) return;
  const agents = AGENT_IDS.flatMap((agent) => {
    const bill = billOf(
      sessions.filter((session) => session.agent === agent),
      now
    );
    return bill ? [[agent, bill]] : [];
  });
  return { all, agents: Object.fromEntries(agents), rates: RATES_FROM };
}
function billOf(sessions, now) {
  const isIncluded = (at) => at > now - YEAR_MS && at <= now;
  const sums = new Sums(sessions);
  for (const { session, usage } of answersIn2(sessions, isIncluded)) sums.add(session, usage);
  const recent = sessions.filter((session) => timesOf(session).some(isIncluded));
  const { tools, servers, idle } = toolsOf(recent);
  if (!sums.total.tokens && !tools) return;
  const times = recent.flatMap(timesOf).filter(isIncluded);
  return {
    since: times.reduce((a, b) => Math.min(a, b)),
    until: times.reduce((a, b) => Math.max(a, b)),
    ...sums.result(),
    crew: crewOf(recent, isIncluded),
    tools,
    servers,
    idle
  };
}
var timesOf = ({ events, usage = [] }) => [...events, ...usage].map(({ at }) => at);
function priceOf(sessions, isIncluded) {
  const price2 = { ...nothing(), since: Infinity };
  for (const { usage } of answersIn2(sessions, isIncluded)) {
    charge(price2, usage);
    price2.since = Math.min(price2.since, usage.at);
  }
  return price2.tokens ? price2 : void 0;
}
function* answersIn2(sessions, isIncluded) {
  const isNew = firstTime();
  for (const session of sessions) {
    for (const usage of session.usage ?? []) {
      const place = placeOf(usage, session);
      if (!isIncluded(usage.at) || !isNew(`${session.agent}|${place}|${usage.id}`)) continue;
      yield { session, usage };
    }
  }
}
var placeOf = ({ id }, session) => /[a-z\d]{12}/i.test(id) && !/^(line|at):/.test(id) ? "" : session.id;
var nothing = () => ({ tokens: 0, cached: 0, priced: 0, usd: 0 });
function charge(cost, usage) {
  const { total, priced, usd } = estimate(usage);
  cost.tokens += total;
  cost.cached += usage.read;
  cost.priced += priced;
  cost.usd += usd;
}
var isExpensiveFirst = (a, b) => b.usd - a.usd || b.tokens - a.tokens;
var contextOf = ({ input, read, write5 = 0, write60 = 0, unpriced = 0 }) => input + read + write5 + write60 + unpriced;
var NO_FOLDER2 = "No folder recorded";
var nameOfFolder = (project) => typeof project === "string" && project.split(/[/\\]/).findLast(Boolean) || NO_FOLDER2;
function monthOf(at) {
  const date2 = new Date(at);
  return `${date2.getFullYear()}-${String(date2.getMonth() + 1).padStart(2, "0")}`;
}
var Sums = class {
  total = nothing();
  subagents = nothing();
  long = nothing();
  models = /* @__PURE__ */ new Map();
  projects = /* @__PURE__ */ new Map();
  months = /* @__PURE__ */ new Map();
  chats = /* @__PURE__ */ new Map();
  rootOf;
  constructor(sessions) {
    this.rootOf = rootFinder(sessions);
  }
  add(session, usage) {
    const root = this.rootOf(session);
    const costs = [
      this.total,
      costIn(this.models, usage.model?.replace(/-\d{8}$/, "") || "Model not recorded"),
      costIn(this.projects, nameOfFolder(root.project ?? session.project)),
      costIn(this.months, monthOf(usage.at)),
      costIn(this.chats, root)
    ];
    if (isSubagent(session)) costs.push(this.subagents);
    if (contextOf(usage) > LONG_CONTEXT) costs.push(this.long);
    for (const cost of costs) charge(cost, usage);
  }
  result() {
    const { total, subagents, long } = this;
    return {
      total,
      subagents,
      long,
      models: named(this.models).sort(isExpensiveFirst),
      projects: named(this.projects).sort(isExpensiveFirst),
      months: everyMonth(this.months),
      chats: [...this.chats].filter(([{ kind }]) => kind === "main").sort(([, a], [, b]) => isExpensiveFirst(a, b)).slice(0, SHOWN_CHATS).map(([session, cost]) => ({ ...cost, ...linkTo(session) }))
    };
  }
};
function costIn(costs, key) {
  const cost = costs.get(key) ?? nothing();
  costs.set(key, cost);
  return cost;
}
var named = (costs) => [...costs].map(([name, cost]) => ({ name, ...cost }));
function everyMonth(costs) {
  const names = [...costs.keys()].sort();
  const months = [];
  if (!names.length) return months;
  const date2 = /* @__PURE__ */ new Date(`${names[0]}-15T12:00`);
  for (let name = names[0]; name <= names.at(-1); name = monthOf(+date2)) {
    months.push({ name, ...costs.get(name) ?? nothing() });
    date2.setMonth(date2.getMonth() + 1);
  }
  return months;
}
function linkTo({ id, agent, project, events }) {
  const isPlainId = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id);
  return {
    agent,
    project: nameOfFolder(project),
    open: isPlainId ? AGENTS[agent].resume + id : "",
    at: events[0]?.at ?? 0
  };
}
var isSubagent = ({ kind, isHelper }) => kind === "subagent" && !isHelper;
function rootFinder(sessions) {
  const byId = new Map(sessions.map((session) => [`${session.agent}|${session.id}`, session]));
  return (session) => {
    const seen = /* @__PURE__ */ new Set();
    let root = session;
    while (root.parent && !seen.has(root)) {
      seen.add(root);
      const parent = byId.get(`${root.agent}|${root.parent}`);
      if (!parent) break;
      root = parent;
    }
    return root;
  };
}
function toolsOf(sessions) {
  const calls = callsIn(sessions);
  const used = /* @__PURE__ */ new Map();
  for (const { server } of calls) if (server) increment(used, server);
  const connected = /* @__PURE__ */ new Map();
  for (const { kind, servers = [] } of sessions) {
    if (kind === "main") for (const server of servers) increment(connected, server);
  }
  return {
    tools: calls.length,
    servers: ranked(used),
    idle: ranked(connected).filter(({ name }) => !used.has(name))
  };
}
function callsIn(sessions) {
  const isNew = firstTime();
  return sessions.flatMap(
    (session) => (session.calls ?? []).filter(
      (call) => isNew(`${session.agent}|${placeOf(call, session)}|${call.id}`)
    )
  );
}
function crewOf(sessions, isIncluded) {
  const rootOf = rootFinder(sessions);
  const isNewAgent = firstTime();
  const perChat = /* @__PURE__ */ new Map();
  for (const session of sessions) {
    if (!isSubagent(session) || !isNewAgent(`${session.agent}|${session.id}`)) continue;
    const root = rootOf(session);
    increment(perChat, `${root.agent}|${root.parent ?? root.id}`);
  }
  const isNewSpan = firstTime();
  const spans = sessions.filter((session) => !session.isHelper).flatMap((session) => {
    const chat = startOf(session) ?? `${session.agent}|${session.id}`;
    return workOf(session, isIncluded).filter(
      ({ from, to }) => isNewSpan(`${chat}|${from}|${to}`)
    );
  });
  const counts = [...perChat.values()];
  return {
    subagents: sum(counts),
    chats: counts.length,
    mostInChat: counts.reduce((a, b) => Math.max(a, b), 0),
    ...overlapOf(spans)
  };
}
function workOf({ events, usage = [] }, isIncluded) {
  const steps = [
    ...events.map(({ at, type }) => ({ at, isEnd: type === "turn_end" || type === "turn_stop" })),
    ...usage.map(({ at }) => ({ at, isEnd: false }))
  ].filter(({ at }) => isIncluded(at)).sort((a, b) => a.at - b.at || Number(a.isEnd) - Number(b.isEnd));
  return steps.flatMap(({ at, isEnd }, i) => {
    const next = steps[i + 1];
    const isWork = !isEnd && next && next.at > at && next.at - at <= LONGEST_STEP;
    return isWork ? [{ from: at, to: next.at }] : [];
  });
}
function overlapOf(spans) {
  const changes = spans.flatMap(({ from, to }) => [
    { at: from, by: 1 },
    { at: to, by: -1 }
  ]).sort((a, b) => a.at - b.at || a.by - b.by);
  const result = { peak: 0, peakAt: 0, workMs: 0, clockMs: 0 };
  let working = 0;
  let last = 0;
  for (const { at, by } of changes) {
    result.workMs += working * (at - last);
    if (working) result.clockMs += at - last;
    last = at;
    working += by;
    if (working > result.peak) Object.assign(result, { peak: working, peakAt: at });
  }
  return result;
}

// src/metrics/replies.ts
var MIN_REPLY_MS = 1e3;
var ASKS = /(?:^|\n|[.!?:;,\u2013\u2014-][\s*_]{1,5})[\s*_>\d.)-]{0,12}(?:do you want|want me|would you (?:like|prefer|rather)|should (?:i|we)\b|shall (?:i|we)\b|can you|could you|which (?:one|option|approach|of)|which [\w ]{1,40} (?:would|do|should) (?:you|i|we)\b|how would you like|what would you like|ready (?:to|for me))(?:[^.!?\n]|\.(?=[\w/]))*\?/i;
var OPTION = /^\s*(?:[-*\u2022]|\(?(?:\d{1,2}|[a-z])[.)])\s+\S/i;
var ADVICE = /^[\s*_]*(?:my recommendation|i(?:'d| would)? recommend|recommended|note)\b/i;
function asksSomething(text) {
  if (endsWithQuestion(text)) return true;
  const withoutCode = text.replace(/```[\s\S]*?(```|$)/g, " ").trim();
  const lastParagraph = withoutCode.split(/\n\s*\n/).at(-1);
  return ASKS.test(lastParagraph) || offersOptions(withoutCode);
}
var endsWithQuestion = (text) => /[?？][\s*_`"')\]]*$/.test(text.trimEnd().slice(-100));
function offersOptions(text) {
  const lines = text.split("\n").filter((line) => line.trim());
  if (ADVICE.test(lines.at(-1) ?? "")) lines.pop();
  const question = lines.findLastIndex((line) => !OPTION.test(line));
  const options = lines.length - 1 - question;
  return question >= 0 && options >= 2 && endsWithQuestion(lines[question]);
}
function measureReplies(sessions, now) {
  const replies = {
    yours: [],
    agents: [],
    runs: [],
    leftOnRead: [],
    finishedSessions: 0
  };
  const talks = sessions.filter(isTalk);
  const isNew = firstTime();
  const endings = /* @__PURE__ */ new Map();
  const continued = continuedChats(sessions);
  for (const session of talks) {
    const chat = new ChatReplies(session.agent, { replies, endings, isNew });
    for (const event of session.events) chat.add(event);
    chat.finish(continued.has(`${session.agent}|${session.id}`));
  }
  const finished = talks.filter((s) => s.events.some((event) => event.type === "turn_end"));
  replies.finishedSessions = new Set(finished.map(startOf)).size;
  for (const { at, ref, agent, isQuestion, isAnswered } of endings.values()) {
    if (isQuestion && !isAnswered && now - at >= DAY_MS) replies.leftOnRead.push({ at, ref, agent });
  }
  return replies;
}
var ChatReplies = class {
  agent;
  shared;
  /** Set only while the agent has finished and nothing else has happened since. */
  end;
  /** The message that the agent works on. */
  asked;
  constructor(agent, shared) {
    this.agent = agent;
    this.shared = shared;
  }
  add(event) {
    switch (event.type) {
      case "human":
        return this.addMessage(event);
      case "agent":
        this.end = void 0;
        return this.addFirstSign(event);
      case "auto":
        return this.closeRun();
      case "turn_start":
        if (!this.end) return;
        this.closeRun();
        this.end.isRestarted = true;
        return;
      case "turn_end":
        this.end = { at: event.at, ref: event.ref, text: event.lastText };
        return;
      case "turn_stop":
        this.closeRun();
        this.end = void 0;
        this.asked = void 0;
    }
  }
  finish(isContinued) {
    this.closeRun();
    const { end, agent, shared } = this;
    if (!end || end.isRestarted) return;
    const key = this.endKey();
    if (shared.endings.has(key)) return;
    const isQuestion = asksSomething(end.text);
    shared.endings.set(key, { ...end, agent, isQuestion, isAnswered: isContinued });
  }
  addMessage(message) {
    const key = messageKey(this.agent, message);
    if (this.end) this.addYourReply(message, key);
    if (!this.end && message.queued) return;
    this.closeRun();
    this.asked = message.queued ? void 0 : { at: message.at, key, isAnswered: false };
    this.end = void 0;
  }
  addYourReply({ at, ref, queued }, key) {
    const { agent, shared } = this;
    const end = this.end;
    shared.endings.set(this.endKey(), { ...end, agent, isQuestion: false, isAnswered: true });
    const ms = at - end.at;
    if (queued || ms < MIN_REPLY_MS || !shared.isNew(`you|${key}`)) return;
    shared.replies.yours.push({ ms, at, ref, agent });
  }
  addFirstSign({ at, ref }) {
    const { asked, agent, shared } = this;
    if (!asked || asked.isAnswered) return;
    asked.isAnswered = true;
    if (at < asked.at || !shared.isNew(`agent|${asked.key}`)) return;
    shared.replies.agents.push({ ms: at - asked.at, at, ref, agent });
  }
  closeRun() {
    const { asked, end, agent, shared } = this;
    if (end && asked && shared.isNew(`run|${asked.key}`)) {
      shared.replies.runs.push({ ms: end.at - asked.at, at: asked.at, ref: end.ref, agent });
    }
    if (end) this.asked = void 0;
  }
  endKey() {
    const { at, text } = this.end;
    return `${this.agent}|${at}|${text.slice(-200)}`;
  }
};
var medianMs = (spans) => spans.length ? median(spans.map((span) => span.ms)) : void 0;
var longest = (spans) => spans.length ? spans.reduce((a, b) => b.ms > a.ms ? b : a) : void 0;

// src/metrics/setup.ts
import { readdir as readdir2, stat as stat2 } from "node:fs/promises";
import { dirname as dirname4, join as join7 } from "node:path";
async function installedSkills(roots) {
  const agents = AGENT_IDS.filter((agent) => AGENTS[agent].logsSkills);
  const own = agents.map((agent) => skillsIn(join7(roots[agent], "skills"), agent));
  const shared = skillsIn(join7(dirname4(roots.codex), ".agents", "skills"), "codex");
  const skills = (await Promise.all([...own, shared])).flat();
  const isNew = firstTime();
  return skills.filter((skill) => isNew(`${skill.agent}|${skill.name}`));
}
async function skillsIn(folder, agent) {
  const names = await readdir2(folder).catch(() => []);
  const visible = names.filter((name) => !name.startsWith("."));
  const skills = await Promise.all(
    visible.map(async (name) => {
      const path = join7(folder, name, "SKILL.md");
      const file = await stat2(path).catch(() => void 0);
      return file && { name, agent, path, addedAt: file.birthtimeMs || file.mtimeMs };
    })
  );
  return skills.filter((skill) => skill !== void 0);
}
var measureSetup = (sessions, skills) => perAgent(
  (agent) => setupOf(
    sessions.filter((session) => session.agent === agent),
    skills.filter((skill) => skill.agent === agent)
  )
);
function setupOf(sessions, installed) {
  const starts = sessions.flatMap((session) => session.events[0]?.at ?? []);
  if (!starts.length) return { used: [], notSeen: [], recent: [] };
  const since = starts.reduce((a, b) => Math.min(a, b));
  const usedNames = new Set(sessions.flatMap((s) => [...s.skillsUsed, ...s.commands ?? []]));
  const unused = installed.filter((skill) => !usedNames.has(skill.name));
  const instructionSizes = sessions.filter((session) => session.kind === "main").map((session) => session.instructionChars ?? 0);
  return {
    since,
    used: installed.filter((skill) => usedNames.has(skill.name)),
    notSeen: unused.filter((skill) => skill.addedAt <= since),
    recent: unused.filter((skill) => skill.addedAt > since),
    largestInstructions: instructionSizes.reduce((a, b) => Math.max(a, b), 0) || void 0
  };
}

// src/shared/labels.ts
var MIN_TIMES = 3;
var MIN_MESSAGES = 20;
var MIN_REPLIES = 5;
var LABELS = {
  "Sweet talker": {
    habit: "please or thanks in at least 6% of messages",
    times: (h) => h.nice,
    share: (h) => h.nice * 100 / (h.messages * 6)
  },
  "Hot-headed": {
    habit: "swear words in at least 1% of messages",
    times: (h) => h.swears,
    share: (h) => h.swears * 100 / h.messages
  },
  "Mixed signals": {
    habit: "\u201CI don't understand\u201D, or similar, in at least 1% of messages",
    times: (h) => h.confused,
    share: (h) => h.confused * 100 / h.messages
  },
  "Night owl": {
    habit: "at least 15% of messages between midnight and 05:00",
    times: (h) => h.late,
    share: (h) => h.late * 100 / (h.messages * 15)
  },
  "Broken record": {
    habit: "the same short message in at least 6% of messages",
    times: (h) => h.topRepeat,
    share: (h) => h.topRepeat * 100 / (h.messages * 6)
  },
  Ghost: {
    habit: "at least 10% of finished conversations left on a question",
    times: (h) => h.leftOnRead,
    share: (h) => h.leftOnRead * 10 / h.finished
  },
  "Control freak": {
    habit: "at least 3 stops or refusals for every 2 conversations",
    times: (h) => h.fights,
    share: (h) => h.fights * 2 / (h.conversations * 3)
  },
  "Dry texter": {
    habit: "half of your messages have 8 words or fewer",
    times: () => MIN_TIMES,
    share: (h) => h.words ? 8 / h.words : 0
  },
  Oversharer: {
    habit: "half of your messages have 20 words or more",
    times: () => MIN_TIMES,
    share: (h) => (h.words ?? 0) / 20
  }
};
var EARNED_TYPES = Object.keys(LABELS);
var TYPE_NAMES = [...EARNED_TYPES, "Low drama", "Just met"];
var LIMITS = {
  ...Object.fromEntries(EARNED_TYPES.map((type) => [type, LABELS[type].habit])),
  "Low drama": "no habit reached its limit",
  "Just met": `fewer than ${MIN_MESSAGES} messages or ${MIN_REPLIES} replies so far`
};
var statusOf = (type) => ({ type, rule: LIMITS[type] });
function chooseStatus(habits) {
  const { messages, replies, medianReplyMs } = habits;
  if (messages < MIN_MESSAGES || replies < MIN_REPLIES || medianReplyMs === void 0) {
    return statusOf("Just met");
  }
  const reached = EARNED_TYPES.map((type) => ({ type, share: LABELS[type].share(habits) })).filter(
    ({ type, share }) => share >= 1 && LABELS[type].times(habits) >= MIN_TIMES
  );
  if (!reached.length) return statusOf("Low drama");
  return statusOf(reached.reduce((best, next) => next.share > best.share ? next : best).type);
}
var SPEAKERS = {
  you: { is: "You're", sends: "You send" },
  me: { is: "I'm", sends: "I send" },
  friend: { is: "Your friend is", sends: "Your friend sends" }
};
function articleFor(type) {
  if (type === "Low drama" || type === "Hot-headed") return "";
  return /^[AEIOU]/.test(type) ? "an " : "a ";
}
function labelOf(type, who) {
  if (type === "Just met") return "We just met";
  if (type === "Mixed signals") return `${SPEAKERS[who].sends} mixed signals`;
  return `${SPEAKERS[who].is} ${articleFor(type)}${type.toLowerCase()}`;
}

// src/shared/text.ts
var onOneLine = (text) => text.replace(/\s+/g, " ").trim();
function shorten(text, max) {
  const line = onOneLine(text);
  return line.length > max ? `${line.slice(0, max).replace(/\s\S*$/, "")}\u2026` : line;
}
function shortenStart(text, max) {
  const line = onOneLine(text);
  return line.length > max ? `\u2026${line.slice(-max).replace(/^\S*\s/, "")}` : line;
}

// src/reports/review.ts
var MIN_FOR_MEDIAN = 5;
var MAX_QUOTE = 220;
async function reportOf({ sessions, failed }, roots, now) {
  const setup = measureSetup(sessions, await installedSkills(roots));
  const talks = sessions.filter(isTalk);
  const reviewFor = (agent) => reviewOf(
    agent,
    talks.filter((session) => session.agent === agent),
    setup[agent],
    now
  );
  return {
    bill: billsOf(sessions, now),
    activity: activityOf(
      talks.map((session) => withTypedSkills(session, setup[session.agent])),
      now
    ),
    reviews: AGENT_IDS.filter((agent) => talks.some((session) => session.agent === agent)).map(reviewFor).sort((a, b) => b.conversations - a.conversations),
    retention: await readRetention(roots),
    coverage: {
      files: sessions.length + failed.length,
      failed: failed.length,
      badLines: sum(sessions.map((session) => session.badLines)),
      skipped: sessions.filter((session) => session.unreadable).length,
      automatic: sessions.filter((session) => session.kind !== "main").length,
      folders: Object.values(roots).map(withoutHome)
    }
  };
}
function withTypedSkills(session, setup) {
  const { commands } = session;
  if (!commands) return session;
  const typed = setup.used.map((skill) => skill.name).filter((name) => commands.has(name));
  return { ...session, skillsUsed: /* @__PURE__ */ new Set([...session.skillsUsed, ...typed]) };
}
var withoutHome = (folder) => folder.startsWith(homedir2() + sep) ? `~${folder.slice(homedir2().length)}` : folder;
function reviewOf(agent, talks, setup, now) {
  const chats = new Map(talks.map((session) => [session.events[0].ref.file, session]));
  const conversations = new Set(talks.map(startOf)).size;
  const replies = measureReplies(talks, now);
  const style = measureStyle(talks);
  const measured = measureFights(talks, now);
  const you = timesOf2(replies.yours);
  const longestWait = longest(replies.yours);
  const counts = {
    nice: style.words.nice.length,
    swear: style.words.swear.length,
    confused: style.words.confused.length
  };
  const exchanges = (moments) => moments.map((moment2) => exchangeAt(chats, moment2)).filter((e) => e !== void 0);
  return {
    agent,
    conversations,
    since: talks.map((s) => s.events[0].at).reduce((a, b) => Math.min(a, b)),
    until: talks.map((s) => s.events.at(-1).at).reduce((a, b) => Math.max(a, b)),
    you,
    agentTimes: timesOf2(replies.agents),
    silence: longestWait && exchangeAt(chats, longestWait),
    unanswered: exchanges(replies.leftOnRead),
    fights: fightsOf(measured, chats),
    forgot: {
      total: measured.forgot.length,
      asked: measured.forgot.filter((summary) => summary.manual).length,
      most: tally(measured.forgot.map((summary) => summary.ref.file))[0]?.count ?? 0
    },
    walkedOut: exchanges(measured.walkedOut),
    style: {
      messages: style.messages,
      hours: style.hours,
      repeated: style.repeated.slice(0, 5),
      counts,
      words: WORDS
    },
    setup: AGENTS[agent].logsSkills ? skillsOf(setup) : void 0,
    status: chooseStatus({
      messages: style.messages,
      replies: you.count,
      medianReplyMs: you.median,
      conversations,
      finished: Math.max(1, replies.finishedSessions),
      nice: counts.nice,
      swears: counts.swear,
      confused: counts.confused,
      late: sum(style.hours.slice(0, 5)),
      leftOnRead: replies.leftOnRead.length,
      fights: measured.fights.filter((fight) => fight.kind !== "plan").length,
      topRepeat: style.repeated[0]?.count ?? 0,
      words: typicalLength(style)
    })
  };
}
var timesOf2 = (spans) => spans.length < MIN_FOR_MEDIAN ? { count: spans.length, values: spans.map((span) => span.ms) } : { count: spans.length, median: medianMs(spans) };
var typicalLength = ({ lengths }) => lengths.toSorted((a, b) => a - b)[Math.floor(lengths.length / 2)];
var skillsOf = ({ since, used, notSeen, recent, largestInstructions }) => since === void 0 ? void 0 : {
  since,
  installed: used.length + notSeen.length + recent.length,
  notSeen: notSeen.map((skill) => skill.name).sort(),
  recent: recent.length,
  instructions: largestInstructions
};
function fightsOf({ fights }, chats) {
  const ofKind = (kind) => fights.filter((fight) => fight.kind === kind);
  const conflicts = fights.filter((fight) => fight.kind !== "plan");
  const [worst] = tally(conflicts.map((fight) => fight.ref.file));
  const worstChat = worst && chats.get(worst.name);
  return {
    stopped: ofKind("stopped").length,
    refused: ofKind("refused").length,
    plans: ofKind("plan").length,
    tools: tally(ofKind("refused").map((fight) => actionOf(fight.tool))).slice(0, 4),
    worst: worstChat && worst.count > 1 ? { ...chatLink(worstChat), count: worst.count } : void 0
  };
}
var TOOLS_BY_ACTION = {
  "run a command": ["Bash", "bash", "run_shell_command", "run_terminal_command"],
  "change a file": ["edit", "replace", "Edit", "MultiEdit"],
  "write a file": ["write", "write_file", "create", "Write"],
  "change a notebook": ["NotebookEdit"],
  "read a file": ["Read"],
  "open a web page": ["WebFetch"],
  "search the web": ["WebSearch"],
  "start a subagent": ["Agent", "Task"],
  "use a skill": ["Skill"]
};
var ACTIONS = new Map(
  Object.entries(TOOLS_BY_ACTION).flatMap(
    ([action, tools]) => tools.map((tool) => [tool, action])
  )
);
var actionOf = (tool) => ACTIONS.get(tool) ?? (tool.startsWith("mcp__") ? "use a connected tool" : "use a tool");
function chatLink({ id, agent, project }) {
  const isPlainId = typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id);
  return {
    project: typeof project === "string" ? basename6(project) : "",
    open: isPlainId ? AGENTS[agent].resume + id : ""
  };
}
function exchangeAt(chats, { ref }) {
  const session = chats.get(ref.file);
  if (!session) return;
  const { events } = session;
  const index = events.findIndex(
    ({ type, ref: { line } }) => line === ref.line && ["human", "turn_end", "turn_stop"].includes(type)
  );
  const event = events[index];
  const base = { agent: session.agent, ...chatLink(session) };
  if (event?.type === "turn_end") return { ...base, saidAt: event.at, said: lastWords(event) };
  const before = events.slice(0, index);
  if (event?.type === "turn_stop") {
    const asked = before.findLast((e) => e.type === "human");
    return { ...base, saidAt: event.at, said: asked ? firstWords(asked) : "" };
  }
  const answer = before.findLast((e) => e.type === "turn_end");
  if (event?.type !== "human" || !answer) return;
  return {
    ...base,
    saidAt: answer.at,
    said: lastWords(answer),
    repliedAt: event.at,
    reply: firstWords(event)
  };
}
var withoutMarkdown = (text) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|`+|^#+ /gm, "");
var firstWords = ({ text }) => shorten(withoutMarkdown(text), MAX_QUOTE);
var lastWords = ({ lastText }) => shortenStart(withoutMarkdown(lastText), MAX_QUOTE);

// src/reports/year.ts
import { homedir as homedir3 } from "node:os";
import { basename as basename7 } from "node:path";

// src/metrics/requests.ts
var KNOWN = [
  [
    /^(?:test|check|verify|try) (?:it |this |the changes? )?(?:in (?:a |the )?(?:real )?browser|with playwright)\b/i,
    "Check the changes in a browser."
  ],
  [
    /^(?:add|write|include) (?:a |some )?(?:regression |unit |integration )?tests?\b/i,
    "Add tests for the change."
  ],
  [
    /^(?:run (?:the |all |all the )?(?:tests?|test suite|specs?|pytest|rspec)|make sure (?:the |all )?tests pass)\b/i,
    "Run the tests and report any failures."
  ],
  [
    /^(?:remove (?:the |any )?(?:unnecessary|unused|dead) code|keep (?:it|this) simple|avoid (?:unnecessary )?abstractions)\b/i,
    "Keep the change simple. Remove unnecessary code."
  ],
  [
    /^(?:show me|send me|take|share) (?:a |the |some )?screenshots?\b/i,
    "Show me a screenshot of the result."
  ],
  [
    /^(?:review (?:the |your )?(?:diff|changes|code)|do a code review)\b/i,
    "Review the diff for bugs before finishing."
  ],
  [/^(?:don['’]?t|do not|never) (?:commit|push)\b/i, "Do not commit or push."],
  [
    /^(?:give me|make|write|show me|create) (?:a |the )?(?:implementation )?plan\b/i,
    "Show me a plan before editing."
  ]
];
var POLITE = /^(?:please|pls|can you|could you)\s+/i;
var ruleFor = (sentence) => KNOWN.find(([pattern]) => pattern.test(sentence.replace(POLITE, "")))?.[1];
var ORDER = /^(?:(?:please|pls) )?(?:avoid|always|never|do not|don['’]?t|keep|use|make sure|check|verify|test|show|run|remove|add|write)\s+\S+\s+\S+/i;
var UNSAFE = /[<>`]|https?:|\b(?:password|secret|token|api.key)\b/i;
function requestsIn(text) {
  return text.split(/\n+|(?<=[.!?])\s+/).flatMap((line) => {
    const sentence = line.trim().replace(/^[-*] +/, "");
    if (!sentence || sentence.length > 180 || UNSAFE.test(sentence)) return [];
    const rule = ruleFor(sentence);
    return rule || ORDER.test(sentence) ? [{ text: sentence, rule }] : [];
  });
}

// src/reports/year.ts
var ENOUGH_IN_MONTH = 10;
var REAL_PROJECT = 15;
var SILENT_DAYS = 60;
var MIN_CHATS_FOR_HABIT = 3;
var LATE_UNTIL_MINUTE = 5 * 60;
function yearFor(now) {
  const date2 = new Date(now);
  return date2.getMonth() < 2 ? date2.getFullYear() - 1 : date2.getFullYear();
}
function yearOf(prompts, sessions, now, year = yearFor(now)) {
  const isInYear = (at) => at <= now && new Date(at).getFullYear() === year;
  const inYear = prompts.filter((prompt) => isInYear(prompt.at));
  const [first] = inYear;
  if (!first) return;
  const counts = new YearCounts(year);
  for (const prompt of inYear) counts.add(prompt);
  counts.setMedians();
  const { days, months, said, late } = counts;
  const newYear = firstDayOf(year);
  const today = Math.min(days.length - 1, dayNumber(now) - newYear);
  const agents = [...counts.agents].map(([agent, count2]) => ({ agent, prompts: count2 })).sort((a, b) => b.prompts - a.prompts);
  const repeated = repeatedTexts(counts.shortTexts).slice(0, 5);
  const mostInDay = Math.max(...days);
  const nextYear = new Date(year + 1, 0, 1).getTime();
  const later = prompts.filter(({ at }) => at >= nextYear && at <= now);
  return {
    year,
    length: days.length,
    today,
    since: first.at,
    until: inYear.at(-1).at,
    prompts: inYear.length,
    chats: counts.chats.size,
    words: sum(counts.lengths.flat()),
    days,
    main: counts.agentsByDay.map((day) => mainAgentOf(day, agents)),
    active: days.filter(Boolean).length,
    ...stretchesOf(days),
    busiest: { day: days.indexOf(mostInDay), prompts: mostInDay },
    hours: counts.hours,
    weekdays: counts.weekdays,
    late,
    agents,
    months,
    eras: erasOf(months),
    projects: projectsOf(inYear, later, newYear, today),
    said: { ...said, repeated },
    first: { at: first.at, agent: first.agent, text: shorten(withoutMarks(first.text), 220) },
    habits: habitsOf(inYear),
    flattery: flatteryOf(sessions, isInYear),
    price: priceOf(sessions, isInYear),
    // The history has no stops and no silences, so the label uses only the
    // habits in your words and hours.
    label: chooseStatus({
      messages: inYear.length,
      replies: inYear.length,
      medianReplyMs: 0,
      conversations: Math.max(1, counts.chats.size),
      finished: 1,
      nice: said.nice,
      swears: said.swear,
      confused: counts.confused,
      late: late.prompts,
      leftOnRead: 0,
      fights: 0,
      topRepeat: repeated[0]?.count ?? 0,
      words: median(counts.lengths.flat())
    }),
    partial: agents.map(({ agent }) => agent).filter((agent) => inYear.every((prompt) => prompt.agent !== agent || prompt.saved)),
    zone: localTimeZone()
  };
}
var firstDayOf = (year) => Date.UTC(year, 0, 1) / DAY_MS;
var GO_AHEAD = /^(?:yes|yep|yeah|ok|okay|sure|go|go ahead|do it|yes please|yes go ahead|continue|proceed|go on|keep going|sounds good|lgtm)$/;
var CORRECTION = /^(?:no(?! (?:problem|worries|rush|need|thanks)\b)|nope|wait|stop|actually|instead|undo|revert|that s wrong|that is wrong|not what i|still not|still doesn t|it s still|wrong)\b/;
var YearCounts = class {
  newYear;
  days;
  agentsByDay;
  hours = Array(24).fill(0);
  weekdays = Array(7).fill(0);
  months = Array.from({ length: 12 }, () => ({
    prompts: 0,
    agents: {},
    median: 0,
    checked: 0,
    nice: 0,
    swear: 0
  }));
  lengths = emptyLists(12);
  agents = /* @__PURE__ */ new Map();
  chats = /* @__PURE__ */ new Set();
  shortTexts = /* @__PURE__ */ new Map();
  said = { checked: 0, nice: 0, swear: 0, questions: 0, goAheads: 0, corrections: 0 };
  late = { prompts: 0 };
  confused = 0;
  latestMinute = -1;
  constructor(year) {
    this.newYear = firstDayOf(year);
    const length = firstDayOf(year + 1) - this.newYear;
    this.days = Array(length).fill(0);
    this.agentsByDay = this.days.map(() => /* @__PURE__ */ new Map());
  }
  add({ at, agent, chat, text }) {
    this.addTime(at, agent);
    increment(this.agents, agent);
    if (chat) this.chats.add(`${agent}|${chat}`);
    if (text.length <= MAX_WORD_COUNT_LENGTH) this.addWords(text, new Date(at).getMonth());
  }
  addTime(at, agent) {
    const date2 = new Date(at);
    const day = dayNumber(at) - this.newYear;
    const month = this.months[date2.getMonth()];
    this.days[day]++;
    increment(this.agentsByDay[day], agent);
    this.hours[date2.getHours()]++;
    this.weekdays[(date2.getDay() + 6) % 7]++;
    month.prompts++;
    month.agents[agent] = (month.agents[agent] ?? 0) + 1;
    const minute = date2.getHours() * 60 + date2.getMinutes();
    if (minute >= LATE_UNTIL_MINUTE) return;
    this.late.prompts++;
    if (minute <= this.latestMinute) return;
    this.latestMinute = minute;
    this.late.latest = at;
  }
  addWords(typed, monthIndex) {
    const text = ownWords(withoutMarks(typed));
    const words = countWords(text);
    if (!words) return;
    const { said } = this;
    const month = this.months[monthIndex];
    const lengths = this.lengths[monthIndex];
    lengths.push(words);
    said.checked++;
    month.checked++;
    if (PATTERNS.nice.test(text)) {
      said.nice++;
      month.nice++;
    }
    if (PATTERNS.swear.test(text)) {
      said.swear++;
      month.swear++;
    }
    if (PATTERNS.confused.test(text)) this.confused++;
    if (/[?？]\s*$/.test(text)) said.questions++;
    const plain = normalize(text);
    if (GO_AHEAD.test(plain)) said.goAheads++;
    if (CORRECTION.test(plain)) said.corrections++;
    if (typed.length <= MAX_REPEATED_LENGTH) increment(this.shortTexts, plain);
  }
  setMedians() {
    for (const [index, month] of this.months.entries()) month.median = median(this.lengths[index]);
  }
};
function mainAgentOf(day, agents) {
  if (!day.size) return -1;
  const counts = agents.map(({ agent }) => day.get(agent) ?? 0);
  return counts.indexOf(Math.max(...counts));
}
function stretchesOf(days) {
  const active = days.flatMap((prompts, day) => prompts ? [day] : []);
  let streak = { days: 0, from: 0, to: 0 };
  let gap;
  let from = active[0];
  let before = from;
  for (const day of active) {
    const missed = day - before - 1;
    if (missed > 0) {
      if (missed > (gap?.days ?? 0)) gap = { days: missed, from: before + 1, to: day - 1 };
      from = day;
    }
    const length = day - from + 1;
    if (length > streak.days) streak = { days: length, from, to: day };
    before = day;
  }
  return { streak, gap };
}
function erasOf(months) {
  const eras = [];
  for (const [month, { prompts: total, agents }] of months.entries()) {
    if (total < ENOUGH_IN_MONTH) continue;
    const counts = Object.entries(agents);
    const [agent, prompts] = counts.reduce((a, b) => b[1] > a[1] ? b : a);
    const last = eras.at(-1);
    if (last?.agent === agent) {
      last.to = month;
      last.prompts += prompts;
    } else {
      eras.push({ agent, from: month, to: month, prompts });
    }
  }
  return eras;
}
var folderOf = (path) => path.replaceAll("\\", "/").replace(/\/\.claude\/worktrees\/.*$/, "").replace(/\/+$/, "");
var nameOf = (folder) => folder === homedir3() ? "Home folder" : basename7(folder) || "/";
var byFolder = (prompts) => Map.groupBy(
  prompts.filter((prompt) => prompt.project),
  (prompt) => folderOf(prompt.project)
);
function projectsOf(prompts, later, newYear, today) {
  const usedLater = byFolder(later);
  const projects = [...byFolder(prompts)].map(([folder, inFolder]) => {
    const days = inFolder.map(({ at }) => dayNumber(at) - newYear);
    const project = {
      name: nameOf(folder),
      prompts: inFolder.length,
      days: new Set(days).size,
      first: days[0],
      last: days.at(-1)
    };
    return { folder, project };
  }).sort((a, b) => b.project.prompts - a.project.prompts);
  const isLeft = ({ folder, project }) => project.prompts >= REAL_PROJECT && today - project.last >= SILENT_DAYS && !usedLater.has(folder);
  const topFive = (chosen) => chosen.slice(0, 5).map(({ project }) => project);
  return {
    count: projects.length,
    all: sum(projects.map(({ project }) => project.prompts)),
    top: topFive(projects),
    left: topFive(projects.filter(isLeft))
  };
}
function habitsOf(prompts) {
  const habits = /* @__PURE__ */ new Map();
  for (const { agent, chat, at, text: typed } of prompts) {
    if (!chat || typed.length > MAX_WORD_COUNT_LENGTH) continue;
    for (const { text, rule } of requestsIn(withoutMarks(typed))) {
      const key = rule ?? normalize(text);
      const habit = habits.get(key) ?? { rule: rule ?? text, known: !!rule, chats: /* @__PURE__ */ new Map() };
      habits.set(key, habit);
      habit.chats.set(`${agent}|${chat}`, { at, text });
    }
  }
  return [...habits.values()].filter(({ chats }) => chats.size >= MIN_CHATS_FOR_HABIT).map(({ rule, known, chats }) => ({
    rule,
    known,
    chats: chats.size,
    said: [...chats.values()].slice(-3).reverse()
  })).sort((a, b) => b.chats - a.chats).slice(0, 8);
}
var YOU_ARE_RIGHT = /\byou(?:['’]re| are) (?:absolutely |completely |totally |quite )?right\b/i;
function flatteryOf(sessions, isInYear) {
  const isNew = firstTime();
  let count2 = 0;
  let since = Infinity;
  for (const { agent, events } of sessions.filter(isReadable)) {
    for (const event of events) {
      if (event.type !== "turn_end" || !isInYear(event.at)) continue;
      since = Math.min(since, event.at);
      if (YOU_ARE_RIGHT.test(event.lastText) && isNew(`${agent}|${event.at}`)) count2++;
    }
  }
  return count2 ? { count: count2, since } : void 0;
}

// src/cli/assets.ts
import { readFile as readFile4 } from "node:fs/promises";
var VERSION = true ? "1.0.2-ko.2" : "";
var readAsset = (name) => readFile4(new URL(`./assets/${name}`, import.meta.url), "utf8");
async function readApp() {
  const [script, style] = await Promise.all([readAsset("chat.js"), readAsset("chat.css")]);
  return { script, style };
}

// src/cli/options.ts
import { parseArgs } from "node:util";

// src/shared/friend-code.ts
var slug = (name) => name.toLowerCase().replaceAll(" ", "-");
var CODE = new RegExp(
  `(?:^|[#\\s])((${AGENT_IDS.join("|")})-(${TYPE_NAMES.map(slug).join("|")})-([0-9a-v]{8,60}))(?=\\s|$)`
);
var MAX_NUMBER = 1e7;
function decode(text) {
  const [, code, agentId, typeSlug, digits] = text.match(CODE) ?? [];
  if (!code || !digits || checkDigit(code.slice(0, -1)) !== code.at(-1)) return;
  const agent = agentId;
  const type = TYPE_NAMES.find((name) => slug(name) === typeSlug);
  const numbers = readNumbers(digits.slice(0, -1));
  if (!type || numbers?.length !== 7 || numbers.some((number) => number > MAX_NUMBER)) return;
  const [yourReply = 0, agentReply = 0, silence = 0, conversations = 0, ...counts] = numbers;
  const [fights = 0, forgot = 0, leftOnRead = 0] = counts;
  if (!conversations) return;
  return {
    agent,
    conversations,
    type,
    yourReply: unpackTime(yourReply),
    agentReply: unpackTime(agentReply),
    silence: unpackTime(silence),
    fights,
    forgot: AGENTS[agent].logsForgetting ? forgot : void 0,
    leftOnRead
  };
}
var TIME_STEPS = [
  { from: 0, size: 50 },
  { from: 59500, size: 3e3 },
  { from: 3597e3, size: 18e4 },
  { from: 17262e4, size: 432e4 }
];
function unpackTime(packed) {
  if (!packed) return void 0;
  const { from, size } = TIME_STEPS[(packed - 1) % TIME_STEPS.length];
  const sizes = Math.floor((packed - 1) / TIME_STEPS.length);
  return Math.max((sizes + 0.5) * size, from);
}
var DIGITS = "0123456789abcdefghijklmnopqrstuv";
var BASE = 16;
function readNumbers(text) {
  const numbers = [];
  let value = 0;
  let place = 1;
  for (const character of text) {
    const digit = DIGITS.indexOf(character);
    value += digit % BASE * place;
    if (digit >= BASE) {
      place *= BASE;
      continue;
    }
    numbers.push(value);
    value = 0;
    place = 1;
  }
  return place === 1 ? numbers : void 0;
}
function checkDigit(text) {
  let hash = 7;
  for (const character of text) hash = (hash * 33 + character.charCodeAt(0)) % 1000003;
  return DIGITS[hash % DIGITS.length];
}

// src/cli/terminal.ts
import { execFile } from "node:child_process";
import { createInterface } from "node:readline/promises";
function fail(message) {
  console.error(message);
  process.exit(1);
}
async function confirm(question, isAgreed) {
  if (isAgreed) return true;
  if (!process.stdin.isTTY) return fail("\nAdd --yes to continue without a question.");
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`
${question} (y/N) `);
  terminal.close();
  return /^y(es)?$/i.test(answer.trim());
}
var progressLine = {
  show(done, total) {
    if (process.stderr.isTTY) process.stderr.write(`\r${done} of ${total} files`);
  },
  clear() {
    if (process.stderr.isTTY) process.stderr.write("\r\x1B[K");
  }
};
var indented = (lines) => lines.map((line) => line ? `  ${line}` : "").join("\n");
var BROWSER_COMMANDS = {
  darwin: ["open"],
  win32: ["rundll32", "url.dll,FileProtocolHandler"]
};
function openBrowser(url) {
  const [program, ...args] = BROWSER_COMMANDS[process.platform] ?? ["xdg-open"];
  execFile(program, [...args, url], () => {
  });
}

// src/cli/options.ts
var HELP = `Left on README \uD55C\uAD6D\uC5B4\uD310 \xB7 \uB0B4 \uCEF4\uD4E8\uD130\uC5D0\uC11C AI \uCF54\uB529 \uAE30\uB85D\uC744 \uBD84\uC11D\uD569\uB2C8\uB2E4.

  npx info-sum/left-on-readme-ko                 \uC62C\uD574 \uACB0\uC0B0 \uC5F4\uAE30
  npx info-sum/left-on-readme-ko --year 2026     \uC5F0\uB3C4 \uC120\uD0DD
  npx info-sum/left-on-readme-ko bill            \uD1A0\uD070\uACFC \uC608\uC0C1 \uBE44\uC6A9 \uD655\uC778
  npx info-sum/left-on-readme-ko vs CODE         \uCE5C\uAD6C\uC640 \uBE44\uAD50
  npx info-sum/left-on-readme-ko spinner         Claude Code \uB85C\uB529 \uBB38\uAD6C \uC124\uC815
  npx info-sum/left-on-readme-ko spinner off     \uC774\uC804 \uB85C\uB529 \uBB38\uAD6C \uBCF5\uC6D0

\uC635\uC158
  --yes           \uB85C\uB529 \uBB38\uAD6C \uBCC0\uACBD\uC744 \uB2E4\uC2DC \uBB3B\uC9C0 \uC54A\uC74C
  --json          \uD1B5\uACC4\uB9CC JSON\uC73C\uB85C \uCD9C\uB825
  --no-open       \uBE0C\uB77C\uC6B0\uC800 \uC790\uB3D9 \uC2E4\uD589 \uB044\uAE30
  --version, --help`;
var COMMANDS = ["review", "bill", "vs", "spinner", "spinner off"];
function readOptions() {
  const { values, positionals } = parse2();
  if (values.help || values.version) {
    console.log(values.help ? HELP : VERSION);
    return;
  }
  const [name, code, ...rest] = positionals;
  const command = name === "vs" && !rest.length ? "vs" : commandFrom(positionals);
  if (!command) return fail(`Unknown command.

${HELP}`);
  if (values.year && !/^20\d\d$/.test(values.year)) {
    return fail("Use a year with four digits, for example --year 2025.");
  }
  return {
    command,
    friend: command === "vs" ? checkedCode(code) : void 0,
    year: values.year ? Number(values.year) : void 0,
    isAgreed: !!values.yes,
    isJson: !!values.json,
    opensBrowser: !values["no-open"]
  };
}
function checkedCode(code) {
  if (!code) {
    return fail(
      "Add the code of your friend: npx info-sum/left-on-readme-ko vs CODE\nIt is in the message that your friend copied at the end of their chat."
    );
  }
  if (!decode(code)) {
    return fail("This code is not complete. Copy the whole message from your friend again.");
  }
  return code;
}
function parse2() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        year: { type: "string" },
        yes: { type: "boolean" },
        json: { type: "boolean" },
        "no-open": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" }
      }
    });
  } catch (error) {
    return fail(`${error.message}

${HELP}`);
  }
}
function commandFrom(words) {
  if (!words.length) return "review";
  const typed = words.join(" ");
  return COMMANDS.find((command) => command === typed && command !== "review" && command !== "vs");
}

// src/shared/format.ts
var SECOND = 1e3;
var MINUTE = 60 * SECOND;
var HOUR = 60 * MINUTE;
var DAY = 24 * HOUR;
var count = (value) => value.toLocaleString("en-GB");
var plural = (value, one, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
function large(value) {
  if (value < 1e6) return count(value);
  const short = (size) => (value / size).toFixed(1).replace(".0", "");
  return value < 99995e4 ? `${short(1e6)} million` : `${short(1e9)} billion`;
}
function money(usd) {
  if (usd > 0 && usd < 0.01) return "under $0.01";
  const digits = usd < 100 ? 2 : 0;
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
var price = ({ usd, tokens, priced }) => priced < tokens ? `${money(usd)}+` : money(usd);
var oneDecimal = (value) => Math.round(value * 10) / 10;
var withUnit = (value, unit) => `${value} ${unit}${value === 1 ? "" : "s"}`;
function duration(ms) {
  if (ms < 10 * SECOND) return withUnit(oneDecimal(ms / SECOND), "second");
  if (ms < 59.5 * SECOND) return withUnit(Math.round(ms / SECOND), "second");
  if (ms < 59.95 * MINUTE) return withUnit(oneDecimal(ms / MINUTE), "minute");
  if (ms < 47.95 * HOUR) return withUnit(oneDecimal(ms / HOUR), "hour");
  return withUnit(oneDecimal(ms / DAY), "day");
}
var dateFormat = (options) => {
  const format = new Intl.DateTimeFormat("en-GB", options);
  return (at) => format.format(at);
};
var DAY_AND_YEAR = { day: "numeric", year: "numeric" };
var TIME = { hour: "2-digit", minute: "2-digit" };
var date = dateFormat({ ...DAY_AND_YEAR, month: "long" });
var shortDate = dateFormat({ ...DAY_AND_YEAR, month: "short" });
function dateRange({ since, until }) {
  const [from, to] = [shortDate(since), shortDate(until)];
  if (from === to) return to;
  const year = to.slice(-5);
  return `${from.endsWith(year) ? from.slice(0, -5) : from} to ${to}`;
}
var moment = dateFormat({ ...DAY_AND_YEAR, month: "short", ...TIME });
var clock = dateFormat(TIME);

// src/cli/verdict-lines.ts
function verdictLines({ type, yourReply, agentReply, fights, leftOnRead }) {
  const lines = [`${labelOf(type, "you")}.`];
  if (yourReply !== void 0 && agentReply !== void 0) {
    lines.push(`I start to answer in ${duration(agentReply)}. You take ${duration(yourReply)}.`);
  }
  if (fights) lines.push(`We had ${plural(fights, "fight")}.`);
  if (leftOnRead) lines.push(`You left ${plural(leftOnRead, "question")} on read.`);
  return lines;
}

// src/shared/year-source.ts
function sourceOf({ agents, partial }) {
  const listed = agents.filter(({ agent }) => !partial.includes(agent));
  if (!listed.length) return;
  const names = list(listed.map(({ agent }) => AGENTS[agent].name));
  const verb = listed.length > 1 ? "keep" : "keeps";
  return `This can go back further than the chats, because ${names} ${verb} a separate list of what you typed.`;
}

// src/cli/year-lines.ts
function yearLines(year) {
  const { prompts, active, streak, gap, months } = year;
  const counts = months.map((month) => month.prompts);
  const busiest = counts.indexOf(Math.max(...counts));
  const longestBreak = gap ? ` Longest break: ${plural(gap.days, "day")}.` : "";
  return present([
    `Your ${year.year}: ${plural(prompts, "message")} on ${plural(active, "day")}.`,
    `Busiest month: ${MONTHS[busiest]}, with ${plural(months[busiest].prompts, "message")}.`,
    `Longest streak: ${plural(streak.days, "day")}.${longestBreak}`,
    sourceOf(year)
  ]);
}

// src/cli/print-review.ts
function printReview({ reviews, coverage, bill, retention }, year, options) {
  for (const review of reviews) printVerdict(review);
  if (year) console.log(`
${indented(yearLines(year))}`);
  else if (options.year) console.log(`Found no messages from ${options.year}.`);
  if (bill) console.log(`
${billLines(billFacts(bill)).join("\n")}`);
  for (const line of missingLines(reviews, retention)) console.log(line);
  if (reviews.length) return;
  if (options.command === "vs") {
    console.log("\nWe need a saved chat to compare you with your friend.");
  }
  console.log(
    year ? "\nYour agents kept the list of your messages, but no whole chats. So there is a year, and no review of each agent." : `Found no conversations in ${list(coverage.folders, "or")}.`
  );
}
function billLines(facts) {
  const { tokens, priced, subagents, atOnce, agents } = facts;
  const rows = agents.map((agent) => [AGENTS[agent.agent].name, priceOf2(agent), dateRange(agent)]);
  if (agents.length > 1) rows.push(["Total", price(facts), ""]);
  const lines = ["What your saved chats cost at API prices (a plan costs less):", ...table(rows)];
  const crew = subagents ? ` That includes ${plural(subagents, "subagent")}.` : "";
  lines.push(`  ${large(tokens)} tokens.${crew}`);
  if (priced && priced < tokens) {
    lines.push(`  The + is for ${large(tokens - priced)} tokens that have no known price.`);
  }
  if (atOnce > 1) lines.push(`  At the busiest moment, ${atOnce} agents worked at the same time.`);
  return lines;
}
function priceOf2(cost) {
  if (!cost.tokens) return "no tokens saved";
  return cost.priced ? price(cost) : "no known price";
}
function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  return rows.map(
    (row) => row.map((cell, i) => i === 1 ? cell.padStart(widths[i]) : cell.padEnd(widths[i])).join("   ").trimEnd()
  ).map((line) => `  ${line}`);
}
function missingLines(reviews, retention) {
  return AGENT_IDS.flatMap((agent) => {
    const days = retention[agent];
    const { name, cleanup } = AGENTS[agent];
    if (!days || days >= 365 || !cleanup || !reviews.some((r) => r.agent === agent)) return [];
    return [
      `
${name} only keeps chats that you used in the last ${plural(days, "day")}.`,
      `To make it keep a year from now on, put this in ${settingsFile(agent)}:`,
      `  ${cleanup.setting}`
    ];
  });
}
function printVerdict(review) {
  const chats = plural(review.conversations, "conversation");
  console.log(`
${AGENTS[review.agent].name}, after ${chats} from ${dateRange(review)}:`);
  console.log(indented(verdictLines(cardFacts(review))));
}

// src/cli/server.ts
import { randomBytes, randomInt } from "node:crypto";
import { createServer } from "node:http";
import { platform, release } from "node:os";

// src/shared/favicon.ts
var BUBBLE = "M7 4.6C13 3.4 19.4 3.5 25 4.7C28.4 5.5 29.4 9 29.3 14C29.2 19.4 28.4 22.4 24.6 23.2C20.6 24 16.6 23.8 13.2 23.7C11.4 25.9 9 27.7 5.8 28.1C7.1 26.4 7.6 25 7.4 23.2C3.6 22.3 2.7 19.2 2.7 14C2.7 8.6 3.6 5.4 7 4.6Z";
var DRAWING = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='${BUBBLE}' fill='#ffd84f' stroke='#2a1238' stroke-width='2.6' stroke-linejoin='round'/><g fill='#2a1238'><circle cx='11' cy='12.6' r='2.3'/><circle cx='21' cy='12.6' r='2.3'/></g><path d='M12 17.8Q16 20.6 20 17.8' fill='none' stroke='#2a1238' stroke-width='2.3' stroke-linecap='round'/></svg>`;
var FAVICON = `data:image/svg+xml,${DRAWING.replaceAll("#", "%23").replaceAll("<", "%3C").replaceAll(">", "%3E")}`;

// src/cli/page.ts
function page({ script, style, data, head, nonce }) {
  const allowed = nonce ? ` nonce="${nonce}"` : "";
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Left on README \xB7 AI \uCF54\uB529 \uACB0\uC0B0</title>
${head}
<style${allowed}>${style}</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="review">${json}</script>
<script type="module"${allowed}>${script}</script>
</body>
</html>`;
}

// src/cli/server.ts
var FAVOURITE_PORT = 5338;
var ANY_PORT = 0;
var NICE_NAME = "left-on-readme.localhost";
var FIRST_TESTED_DARWIN = 27;
var KEY_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
var KEY_LENGTH = 10;
async function serve(content) {
  const path = `/${randomKey()}`;
  let port = 0;
  const opened = await openFreePort((request, response) => {
    const hosts = [`${NICE_NAME}:${port}`, `localhost:${port}`];
    if (!hosts.includes(request.headers.host ?? "")) return sendError(response, 403);
    if (request.method !== "GET" || request.url !== path) return sendError(response, 404);
    const nonce = randomBytes(16).toString("base64");
    response.writeHead(200, headersFor(nonce));
    response.end(page({ ...content, nonce, head: `<link rel="icon" href="${FAVICON}">` }));
  });
  port = opened.port;
  const close = () => {
    for (const server of opened.servers) server.close();
  };
  return { url: `http://${hostName()}:${port}${path}`, close };
}
var randomKey = () => Array.from({ length: KEY_LENGTH }, () => KEY_LETTERS[randomInt(KEY_LETTERS.length)]).join("");
function sendError(response, status) {
  response.writeHead(status).end();
}
var headersFor = (nonce) => ({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "content-security-policy": [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "font-src data:",
    "img-src data: blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join("; ")
});
function hostName(system = platform(), version = release()) {
  const isOldMac = system === "darwin" && Number.parseInt(version, 10) < FIRST_TESTED_DARWIN;
  return isOldMac ? "localhost" : NICE_NAME;
}
async function openFreePort(handler) {
  for (const port of [FAVOURITE_PORT, ANY_PORT]) {
    try {
      return await openPort(handler, port);
    } catch (error) {
      if (!isPortTaken(error)) throw error;
    }
  }
  return openPort(handler, ANY_PORT);
}
async function openPort(handler, wanted) {
  const first = createServer(handler);
  const second = createServer(handler);
  const port = await listen(first, wanted, "127.0.0.1");
  try {
    await listen(second, port, "::1");
    return { port, servers: [first, second] };
  } catch (error) {
    if (!isPortTaken(error)) return { port, servers: [first] };
    first.close();
    throw error;
  }
}
var listen = (server, port, host) => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, host, () => resolve(server.address().port));
});
var isPortTaken = (error) => error.code === "EADDRINUSE";

// src/cli/spinner.ts
import { join as join9 } from "node:path";

// src/shared/loading-lines.ts
function loadingLines(facts) {
  const { agentReply, yourReply, silence, fights, leftOnRead, forgot = 0 } = facts;
  const questions = leftOnRead === 1 ? "the question" : `the ${leftOnRead} questions`;
  return [
    agentReply !== void 0 && `Answering in ${duration(agentReply)}, unlike some people`,
    yourReply !== void 0 && `Waiting ${duration(yourReply)} for you, as usual`,
    silence !== void 0 && `Remembering the ${duration(silence)} you said nothing`,
    fights > 0 && `Not bringing up our ${plural(fights, "fight")}`,
    leftOnRead > 0 && `Thinking about ${questions} you never answered`,
    forgot > 0 && "Trying to remember what we talked about",
    "Leaving you on read",
    "Typing, deleting, typing again",
    "Pretending I read the README"
  ].filter((line) => line !== false);
}

// src/cli/spinner-settings.ts
import { existsSync } from "node:fs";
import { readFile as readFile5, realpath, rename, rm, stat as stat3, writeFile } from "node:fs/promises";
import { join as join8 } from "node:path";
import { isDeepStrictEqual } from "node:util";
async function spinnerOn(root, lines) {
  const file = await openSettings(root);
  const { settings } = file;
  const note = await readNote(root);
  const isOurs = note && isDeepStrictEqual(settings.spinnerVerbs, note.ours);
  const before = isOurs ? note.before : settings.spinnerVerbs;
  const ours = { mode: "replace", verbs: lines };
  await writeFile(notePath(root), JSON.stringify({ before, ours }, null, 2));
  settings.spinnerVerbs = ours;
  await saveSettings(file);
}
async function spinnerOff(root) {
  const file = await openSettings(root);
  const { settings } = file;
  const note = await readNote(root);
  if (!note || !isDeepStrictEqual(settings.spinnerVerbs, note.ours)) return false;
  if (note.before === void 0) delete settings.spinnerVerbs;
  else settings.spinnerVerbs = note.before;
  await saveSettings(file);
  await rm(notePath(root));
  return true;
}
var notePath = (root) => join8(root, "left-on-readme-spinner.json");
async function readNote(root) {
  const path = notePath(root);
  return existsSync(path) ? JSON.parse(await readFile5(path, "utf8")) : void 0;
}
async function openSettings(root) {
  const link = join8(root, "settings.json");
  if (!existsSync(link)) return { path: link, settings: {}, indent: 2 };
  const path = await realpath(link);
  const text = await readFile5(path, "utf8");
  const indent = text.match(/^[ \t]+(?=")/m)?.[0] ?? 2;
  return { path, settings: parseSettings(text, path), indent };
}
function parseSettings(text, path) {
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    throw new Error(`${path} is not valid JSON, so we did not change it.`);
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error(`${path} has an unexpected form, so we did not change it.`);
  }
  return settings;
}
async function saveSettings({ path, settings, indent }) {
  const mode = existsSync(path) ? (await stat3(path)).mode : 384;
  const newPath = `${path}.left-on-readme`;
  await writeFile(newPath, `${JSON.stringify(settings, null, indent)}
`, { mode });
  await rename(newPath, path);
}

// src/cli/spinner.ts
async function changeLoadingLine(reviews, root, isAgreed) {
  const review = reviews.find(({ agent }) => agent === "claude");
  if (!review) {
    return fail(
      "The loading line works only in Claude Code, and we found no conversations with it."
    );
  }
  const lines = loadingLines(cardFacts(review));
  console.log(`
Claude Code will show these while it works:
${indented(lines.map((line) => `${line}\u2026`))}

They replace the normal loading words in the terminal. We change one setting, spinnerVerbs, in ${join9(root, "settings.json")}.
To undo it: npx info-sum/left-on-readme-ko spinner off`);
  if (!await confirm("Change the setting?", isAgreed)) return console.log("Nothing changed.");
  await spinnerOn(root, lines);
  console.log("Done. Start a new Claude Code session to see them.");
}
async function restoreLoadingLine(root) {
  const isRestored = await spinnerOff(root);
  console.log(
    isRestored ? "Your old loading line is back." : "Our lines are not in your Claude Code settings, so we changed nothing."
  );
}

// src/cli/main.ts
if (isMainThread) await main().catch((error) => fail(error.message));
else answerJobs();
async function main() {
  const options = readOptions();
  if (!options) return;
  const roots = defaultRoots();
  if (options.command === "spinner off") return restoreLoadingLine(roots.claude);
  if (!options.isJson) {
    console.log(`Reading your saved ${ALL_NAMES} sessions on this computer.`);
  }
  const loaded = await loadSessions(roots, {
    onProgress: options.isJson ? void 0 : progressLine.show,
    workerUrl: new URL(import.meta.url)
  });
  if (!options.isJson) progressLine.clear();
  const now = Date.now();
  const prompts = await promptsOf(roots, loaded.sessions, loaded.failed);
  const report = await reportOf(loaded, roots, now);
  const year = yearOf(prompts, loaded.sessions, now, options.year);
  if (options.isJson) {
    const numbers = {
      year: year && yearNumbers(year),
      bill: report.bill && billNumbers(report.bill),
      agents: report.reviews.map(cardFacts)
    };
    return console.log(JSON.stringify(numbers, null, 2));
  }
  printReview(report, year, options);
  if (options.command === "spinner") {
    return changeLoadingLine(report.reviews, roots.claude, options.isAgreed);
  }
  await showPage({ ...report, year, friend: options.friend }, options);
}
async function showPage(data, { opensBrowser, command }) {
  const served = await serve({ ...await readApp(), data });
  const url = command === "bill" ? `${served.url}#bill` : served.url;
  console.log(`
Full report: ${url}
Press Ctrl+C to stop.`);
  if (opensBrowser) openBrowser(url);
}
