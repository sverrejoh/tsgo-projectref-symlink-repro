// Pure typescript-go repro: drives `tsgo --lsp` (the language server, where the
// source-of-project-reference redirect is enabled) and reports the diagnostics
// for packages/a/src/index.ts. No oxlint/tsgolint involved.
//
// Expected (buggy): TS2307 "Cannot find module 'b/lib/File'..." because tsgo
// fails to redirect the symlinked, unbuilt project reference to source.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const tsgo = path.join(here, "node_modules", ".bin", "tsgo");
const aFile = path.join(here, "packages", "a", "src", "index.ts");
const rootUri = pathToFileURL(here).href;
const aUri = pathToFileURL(aFile).href;

const child = spawn(tsgo, ["--lsp", "--stdio"], { stdio: ["pipe", "pipe", "ignore"] });

let nextId = 1;
const pending = new Map();
function write(msg) {
  const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...msg }), "utf8");
  child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
  child.stdin.write(body);
}
function request(method, params) {
  const id = nextId++;
  write({ id, method, params });
  return new Promise((res) => pending.set(id, res));
}
function notify(method, params) { write({ method, params }); }
function reply(id, result) { write({ id, result }); }

let buf = Buffer.alloc(0);
const publishDiags = [];
child.stdout.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  for (;;) {
    const he = buf.indexOf("\r\n\r\n");
    if (he === -1) return;
    const m = /Content-Length:\s*(\d+)/i.exec(buf.subarray(0, he).toString("utf8"));
    const start = he + 4;
    if (!m) { buf = buf.subarray(start); continue; }
    const len = Number(m[1]);
    if (buf.length < start + len) return;
    const msg = JSON.parse(buf.subarray(start, start + len).toString("utf8"));
    buf = buf.subarray(start + len);
    handle(msg);
  }
});

function handle(msg) {
  // Response to one of our requests
  if (msg.id !== undefined && msg.method === undefined) {
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
    return;
  }
  // Server -> client request: must answer so the server doesn't block
  if (msg.id !== undefined && msg.method) {
    if (msg.method === "workspace/configuration") {
      reply(msg.id, (msg.params?.items ?? [{}]).map(() => ({})));
    } else {
      reply(msg.id, null); // registerCapability, workDoneProgress/create, etc.
    }
    return;
  }
  // Notification
  if (msg.method === "textDocument/publishDiagnostics") publishDiags.push(msg.params);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error(m); child.kill(); process.exit(2); };
const timer = setTimeout(() => fail("timed out waiting for tsgo language server"), 30000);

const init = await request("initialize", {
  processId: process.pid,
  rootUri,
  workspaceFolders: [{ uri: rootUri, name: "repro" }],
  capabilities: {
    workspace: {
      configuration: true,
      didChangeWatchedFiles: { dynamicRegistration: true },
    },
    window: { workDoneProgress: true },
    textDocument: {
      synchronization: { dynamicRegistration: true },
      publishDiagnostics: {},
      diagnostic: { dynamicRegistration: true },
    },
  },
});
const hasPull = !!init?.result?.capabilities?.diagnosticProvider;
notify("initialized", {});
notify("textDocument/didOpen", {
  textDocument: { uri: aUri, languageId: "typescript", version: 1, text: readFileSync(aFile, "utf8") },
});

let items = [];
if (hasPull) {
  const pull = await request("textDocument/diagnostic", { textDocument: { uri: aUri } });
  items = pull?.result?.items ?? pull?.result?.kind === "full" ? pull.result.items : [];
}
if (!items || items.length === 0) {
  // wait for push diagnostics
  for (let i = 0; i < 20 && publishDiags.length === 0; i++) await sleep(250);
  const pushed = publishDiags.find((p) => decodeURIComponent(p.uri) === decodeURIComponent(aUri));
  items = pushed?.diagnostics ?? [];
}
clearTimeout(timer);
child.kill();

console.log(`tsgo ${init?.result?.serverInfo?.version ?? ""} language server — diagnostics for packages/a/src/index.ts:`);
if (!items || items.length === 0) {
  console.log("  (none — resolved correctly)");
  process.exit(0);
}
for (const d of items) console.log(`  [TS${d.code ?? "?"}] ${String(d.message).split("\n")[0]}`);
process.exit(1);
