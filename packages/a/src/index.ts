// "b/lib/File" is the (unbuilt) declaration output of packages/b/src/File/index.ts.
// tsgo should redirect this project-reference import to that source file.
import { helper } from "b/lib/File";

export const result: number = helper();
