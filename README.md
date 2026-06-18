# typescript-go: source-of-project-reference redirect fails for a symlinked, unbuilt project reference (directory subpath)

Runnable repro for a [microsoft/typescript-go](https://github.com/microsoft/typescript-go)
bug. `oxlint --type-aware` uses **tsgolint**, which embeds **typescript-go** for
type information, so this exercises typescript-go's project-reference resolution.

## TL;DR

```bash
npm install
npm run repro     # <-- prints 2 "error typed" errors (the bug)
```

Expected (buggy) output:

```
packages/a/src/index.ts:6:14: error typescript(no-unsafe-assignment): Unsafe assignment of an error typed value.
packages/a/src/index.ts:6:31: error typescript(no-unsafe-call): Unsafe call of a(n) `error` type typed value.
```

`packages/a/src/index.ts` does nothing unsafe — `helper` is declared
`() => number`. The errors appear only because `helper` resolved to the TS
`error` type: typescript-go failed to redirect the project-reference import to
the dependency's **source**.

## Why it's a resolution bug, not a real type error

Build the dependency's declaration output and the errors disappear:

```bash
npm run build-dep   # tsc -b packages/b  -> creates packages/b/lib/**/*.d.ts
npm run repro       # 0 errors
npm run clean-dep   # remove packages/b/lib  -> back to the failing state
```

So the only variable is whether `packages/b/lib` exists. The redirect that is
supposed to make the unbuilt `lib/File/index.d.ts` resolve to
`src/File/index.ts` is not firing.

## The setup that triggers it

- `packages/b` is a project reference (`composite`, `outDir: lib`, `rootDir: src`).
  Its `lib/` is **not built**.
- `b` is consumed through a **symlinked** `node_modules` entry
  (`node_modules/b -> packages/b`), as created by npm/pnpm/yarn workspaces. This
  is the pnpm / yarn-strict / "isolated" install layout.
- The import is a **directory subpath**: `import { helper } from "b/lib/File"`
  where the source is `packages/b/src/File/index.ts`. A plain file subpath
  (`src/Foo.ts`) usually resolves; the directory form is what trips it, because
  the resolver `DirectoryExists`-probes the unbuilt subpath directory first.

## Classic TypeScript resolves the same setup

The identical on-disk project, opened through the TypeScript 5.9 language
service (`ts.server.ProjectService`, i.e. the typescript-eslint / editor path),
resolves `b/src/File/index.ts` to source with **no diagnostics**. So this is a
typescript-go regression relative to Strada.

## Affects both tsgo paths

This reproduces in **both** typescript-go entry points:
- the batch `compiler.NewProgram` path (what tsgolint uses), and
- the `internal/project` language-service path (the editor).

The existing typescript-go `TestProjectReferencesProgram` symlink tests pass
only because their fixtures use *file* subpaths that happen to probe the package
root before the subpath.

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

## For typescript-go maintainers

`maintainer-go-test/symlinkrepro_test.go` is a self-contained Go test
(real temp dir + real symlink, `osvfs`) that fails on `main`. See that folder's
README.

## Versions

- `oxlint` 1.x, `oxlint-tsgolint` 0.23.0 (embeds typescript-go; also reproduces
  on typescript-go `main`)
- compared against TypeScript `5.9.3`
