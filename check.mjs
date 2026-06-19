// Ask the native TypeScript compiler (`tsc --lsp`) for the diagnostics of packages/a/src/index.ts and print them.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const uri = pathToFileURL(`${process.cwd()}/packages/a/src/index.ts`).href;
const tsgo = spawn("./node_modules/.bin/tsc", ["--lsp", "--stdio"]);

const send = (m) => {
  const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...m }));
  tsgo.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
  tsgo.stdin.write(body);
};

let buf = Buffer.alloc(0);
tsgo.stdout.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (let i; (i = buf.indexOf("\r\n\r\n")) !== -1; ) {
    const len = +/Content-Length: (\d+)/i.exec(buf.subarray(0, i))[1];
    if (buf.length < i + 4 + len) break;
    const msg = JSON.parse(buf.subarray(i + 4, i + 4 + len));
    buf = buf.subarray(i + 4 + len);
    // Answer the server's own requests (registerCapability, configuration, …) so it doesn't block.
    if (msg.id !== undefined && msg.method)
      send({ id: msg.id, result: msg.method === "workspace/configuration" ? msg.params.items.map(() => ({})) : null });
    // Our pull-diagnostics response (id 2).
    if (msg.id === 2) {
      const items = msg.result?.items ?? [];
      console.log(items.length ? items.map((x) => `TS${x.code}: ${x.message}`).join("\n") : "no diagnostics — resolved correctly");
      tsgo.kill();
      process.exit(items.length ? 1 : 0);
    }
  }
});

send({ id: 1, method: "initialize", params: { processId: process.pid, rootUri: pathToFileURL(process.cwd()).href, capabilities: { workspace: { configuration: true } } } });
send({ method: "initialized", params: {} });
send({ method: "textDocument/didOpen", params: { textDocument: { uri, languageId: "typescript", version: 1, text: readFileSync(new URL(uri), "utf8") } } });
send({ id: 2, method: "textDocument/diagnostic", params: { textDocument: { uri } } });
setTimeout(() => { console.error("timed out"); tsgo.kill(); process.exit(2); }, 20000);
