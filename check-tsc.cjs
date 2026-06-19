// Type-check packages/a with the TypeScript compiler API, enabling the
// source-of-project-reference redirect the same way the editor / language
// service does. Classic TypeScript resolves "b/lib/File" from packages/b's
// SOURCE even though packages/b/lib is not built.
const ts = require("typescript-6"); // JS TypeScript 6.0.3 (the release before the native port)
const path = require("path");
const cwd = process.cwd();
const cfg = ts.getParsedCommandLineOfConfigFile(
  path.join(cwd, "packages/a/tsconfig.json"), {},
  { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => console.error("CFG", d.messageText) },
);
const host = ts.createCompilerHost(cfg.options);
host.useSourceOfProjectReferenceRedirect = () => true;
const program = ts.createProgram({
  rootNames: cfg.fileNames, options: cfg.options, projectReferences: cfg.projectReferences, host,
});
const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
console.log(`TypeScript ${ts.version}: ${diags.length ? diags.join("\n") : "no diagnostics — resolved correctly"}`);
process.exit(diags.length ? 1 : 0);
