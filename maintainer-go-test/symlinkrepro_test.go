package compiler_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/microsoft/typescript-go/internal/bundled"
	"github.com/microsoft/typescript-go/internal/compiler"
	"github.com/microsoft/typescript-go/internal/core"
	"github.com/microsoft/typescript-go/internal/tsoptions"
	"github.com/microsoft/typescript-go/internal/vfs/osvfs"
)

// Reproduces the source-of-project-reference redirect failing for a DIRECTORY
// subpath import (`b/lib/File`, whose source is `b/src/File/index.ts`) into an
// unbuilt referenced package reached through a symlinked node_modules entry
// (pnpm / yarn-strict layout). The package's declaration output (lib/) is NOT
// built. The redirect should map node_modules/b/lib/File -> b/src/File/index.ts,
// but the package symlink is not yet in knownSymlinks when the resolver
// DirectoryExists-probes the subpath, so resolution fails and B's source never
// enters the program.
//
// Fails on main (resolved == false). The JS language service (tsserver) resolves
// the identical fixture.
func TestSymlinkProjectReferenceDirectorySubpathRepro(t *testing.T) {
	if !bundled.Embedded {
		t.Skip("bundled libs not embedded")
	}
	root := t.TempDir()
	write := func(rel, content string) {
		p := filepath.Join(root, rel)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("packages/b/package.json", `{"name":"b","main":"lib/index.js","types":"lib/index.d.ts"}`)
	write("packages/b/tsconfig.json", `{"compilerOptions":{"composite":true,"outDir":"lib","rootDir":"src","declaration":true}}`)
	write("packages/b/src/File/index.ts", `export function helper(): number { return 42; }`)
	write("packages/a/tsconfig.json", `{"compilerOptions":{"composite":false,"noEmit":true,"outDir":"lib","rootDir":"src","moduleResolution":"bundler","types":[]},"files":["src/index.ts"],"references":[{"path":"../b"}]}`)
	write("packages/a/src/index.ts", "import { helper } from \"b/lib/File\";\nexport const r = helper();")

	// Real symlink: node_modules/b -> ../packages/b   (b's lib/ is NOT built)
	if err := os.MkdirAll(filepath.Join(root, "node_modules"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join("..", "packages", "b"), filepath.Join(root, "node_modules", "b")); err != nil {
		t.Fatal(err)
	}

	fs := bundled.WrapFS(osvfs.FS())
	host := compiler.NewCompilerHost(filepath.Join(root, "packages", "a"), fs, bundled.LibPath(), nil, nil)
	parsed, errs := tsoptions.GetParsedCommandLineOfConfigFile(
		filepath.Join(root, "packages", "a", "tsconfig.json"),
		&core.CompilerOptions{}, nil, host, nil,
	)
	if len(errs) > 0 {
		t.Fatalf("config errors: %v", errs)
	}
	program := compiler.NewProgram(compiler.ProgramOptions{
		Config:                      parsed,
		Host:                        host,
		UseSourceOfProjectReference: true,
	})

	src := filepath.Join(root, "packages", "b", "src", "File", "index.ts")
	if program.GetSourceFile(src) == nil {
		t.Fatalf("symlinked unbuilt directory-subpath project reference did not resolve to source")
	}
}
