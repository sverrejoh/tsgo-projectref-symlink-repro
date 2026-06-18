# typescript-go: source-of-project-reference redirect fails for a symlinked, unbuilt project reference (directory subpath)

Runnable repro for a [microsoft/typescript-go](https://github.com/microsoft/typescript-go)
bug, using **tsgo directly** (its `--lsp` language server, via
`@typescript/native-preview`). No third-party tooling.

## TL;DR

```bash
npm install
npm run repro       # tsgo language server: TS2307 (the bug)
npm run tsc-check   # classic TypeScript, redirect enabled: resolves from source, 0 errors
```

`npm run repro` drives `tsgo --lsp` (`repro-tsgo-lsp.mjs`), opens
`packages/a/src/index.ts`, and prints the diagnostics:

```
tsgo 7.0.0-dev… language server — diagnostics for packages/a/src/index.ts:
  [TS2307] Cannot find module 'b/lib/File' or its corresponding type declarations.
```

`packages/b` is a project reference; the import should redirect to its **source**
(`packages/b/src/File/index.ts`) even though `packages/b/lib` is not built. tsgo
fails to.

## It's a resolution bug, not a missing build

Build the dependency's declaration output and the error disappears:

```bash
npm run build-dep   # tsc -b packages/b  -> creates packages/b/lib/**/*.d.ts
npm run repro       # (none — resolved correctly)
npm run clean-dep   # remove packages/b/lib  -> back to the failing state
```

The only variable is whether `packages/b/lib` exists. The
source-of-project-reference redirect that should make the unbuilt
`lib/File/index.d.ts` resolve to `src/File/index.ts` is not firing.

## Classic TypeScript resolves the identical project

```bash
npm run tsc-check
```

```
TypeScript version: 5.9.3
b/src/File/index.ts resolved from source: true
diagnostics: (none — resolves correctly)
```

`check-tsc.cjs` uses the TypeScript compiler API with the **same** feature the
editor enables (`host.useSourceOfProjectReferenceRedirect = () => true`). Strada
resolves from source; tsgo does not — a regression on the identical input.

(Plain batch `tsc -p` / `tsgo -p` both report `TS2307`, because the redirect is
a language-service feature and is not enabled by batch compilation. The editor,
typescript-eslint, and tsgolint all enable it.)

## The setup that triggers it

- `packages/b` is a project reference (`composite`, `outDir: lib`, `rootDir: src`).
  Its `lib/` is **not built**.
- `b` is consumed through a **symlinked** `node_modules` entry
  (`node_modules/b -> packages/b`, created by npm/pnpm/yarn workspaces — the
  pnpm / yarn-strict / "isolated" install layout).
- The import is a **directory subpath**: `import { helper } from "b/lib/File"`
  where the source is `packages/b/src/File/index.ts`. A plain file subpath
  (`src/Foo.ts`) usually resolves; the directory form is what trips it, because
  the resolver `DirectoryExists`-probes the unbuilt subpath directory first.

## Root cause (short)

The dts faking host resolves symlinked paths via `knownSymlinks`, populated
lazily by `handleDirectoryCouldBeSymlink` only when an *existing* directory is
probed. For a directory subpath the resolver probes the unbuilt subpath dir
(`node_modules/b/lib/File`) before the package root (`node_modules/b`), so the
package symlink isn't known yet, the lookup misses, and tsgo's `cachedvfs`
caches the negative. Classic TS avoids this because its symlink cache is
program-wide and pre-warmed during module resolution
(`setSymlinksFromResolution` / `guessDirectorySymlink`); tsgo's faking host uses
a fresh per-program cache that isn't fed from resolution.

This reproduces in both tsgo entry points — the `internal/project`
language-service path (above) and the batch `compiler.NewProgram` path (so it
also affects oxlint's `--type-aware` / tsgolint, which embeds typescript-go).

## For typescript-go maintainers

`maintainer-go-test/symlinkrepro_test.go` is a self-contained Go test (real temp
dir + real symlink, `osvfs`) that fails on `main`. See that folder's README.

## Versions

- `@typescript/native-preview` 7.0.0-dev (also reproduces on typescript-go `main`)
- compared against TypeScript `5.9.3`
