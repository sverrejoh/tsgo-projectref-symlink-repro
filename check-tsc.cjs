// Type-checks packages/a with the TypeScript compiler API, enabling the
// source-of-project-reference redirect (host.useSourceOfProjectReferenceRedirect
// -> true) exactly as the editor / language service and tsgolint do. This is the
// "classic TypeScript" side of the comparison: it should resolve B from SOURCE
// even though B's lib/ is not built.
const ts = require("typescript");
const path = require("path");
const configPath = path.resolve(__dirname, "packages/a/tsconfig.json");
const cfg = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (d) => console.error("CONFIG:", d.messageText),
});
const host = ts.createCompilerHost(cfg.options);
host.useSourceOfProjectReferenceRedirect = () => true;
const program = ts.createProgram({
  rootNames: cfg.fileNames,
  options: cfg.options,
  projectReferences: cfg.projectReferences,
  host,
});
const bSrc = path.resolve(__dirname, "packages/b/src/File/index.ts");
const resolvedToSource = !!program.getSourceFile(bSrc);
const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
console.log("TypeScript version:", ts.version);
console.log("b/src/File/index.ts resolved from source:", resolvedToSource);
console.log("diagnostics:", diags.length ? diags : "(none — resolves correctly)");
process.exit(resolvedToSource && diags.length === 0 ? 0 : 1);
