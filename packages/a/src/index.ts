import { helper } from "b/lib/File";

// If the project reference resolved B from source, `helper` is `() => number`
// and this is fine. If resolution failed, `helper` is `error`-typed and the
// type-aware no-unsafe rules fire.
export const result: number = helper();
