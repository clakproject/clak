import { file } from "../lib/names.ts";

/// The hub's lines name an executable by its path, or say in words that there is none.
export const isPath = (text: string): boolean => /^(\/|[A-Za-z]:\\)/.test(text);

/// An executable as the question names it: the file of a path, or the words.
export const named = (exe: string | undefined): string | undefined => (exe && isPath(exe) ? file(exe) : exe);
