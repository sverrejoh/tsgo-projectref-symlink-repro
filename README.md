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
`TS2307`. The previous TypeScript version resolves the same project from source:

```bash
npm run tsc   # -> "TypeScript 6.0.3: no diagnostics — resolved correctly"
```

Building the dependency also fixes it, so it's a resolution bug, not a type error:

```bash
npx tsgo -b packages/b   # build packages/b/lib
npm test                 # -> "no diagnostics — resolved correctly"
rm -rf packages/b/lib    # back to the failing state
```

`check.mjs` opens the file against `tsgo --lsp`; `check-tsc.cjs` does the same
through TypeScript 6.0.3's compiler API. (The redirect is a language-service
feature, so plain `tsgo -p` / `tsc -p` don't exercise it.)
