# tsgo project-reference redirect bug (symlinked, unbuilt dependency)

Minimal repro for [microsoft/typescript-go](https://github.com/microsoft/typescript-go).

```bash
npm install
npm test
```

Prints:

```
TS2307: Cannot find module 'b/lib/File' or its corresponding type declarations.
```

## What this is

- `packages/b` is a project reference. Its source is `packages/b/src/File/index.ts`;
  its build output `packages/b/lib/` is **not built**.
- `npm install` symlinks it into `node_modules/b` (a normal workspace install).
- `packages/a/src/index.ts` imports `b/lib/File`.

tsgo's source-of-project-reference redirect should resolve `b/lib/File` to
`packages/b/src/File/index.ts` even though `lib/` isn't built — but it reports
`TS2307` instead. Classic TypeScript (tsserver) and a built dependency both
resolve fine:

```bash
npx tsgo -b packages/b   # build packages/b/lib
npm test                 # -> "no diagnostics — resolved correctly"
rm -rf packages/b/lib    # back to the failing state
```

So this is a resolution bug, not a real type error.

`check.mjs` just opens `packages/a/src/index.ts` against `tsgo --lsp` and prints
its diagnostics (the redirect is a language-service feature, so plain
`tsgo -p` / `tsc -p` don't exercise it).
