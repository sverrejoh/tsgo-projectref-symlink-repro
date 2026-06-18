# Minimal typescript-go Go repro

Drop `symlinkrepro_test.go` into `internal/compiler/` of a typescript-go
checkout and run:

    go test ./internal/compiler/ -run TestSymlinkProjectReferenceDirectorySubpathRepro -v

It FAILS on `main` (`resolved == false`). It creates a real temp dir with a real
`node_modules/b -> ../packages/b` symlink, an unbuilt `lib/`, and a directory
subpath import. The same fixture resolves correctly in the classic TypeScript
language service (tsserver) and in the project-service path with the symlink
cache pre-warmed.
