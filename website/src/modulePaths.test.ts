import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

// Extensionless TypeScript imports try .ts before .tsx. On common Mac/Windows
// filesystems, ./Players can therefore resolve players.ts instead of Players.tsx.
// Detect the same ambiguity on case-sensitive CI rather than disabling casing checks.
function ambiguousModules(paths: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const path of paths) {
    if (!/\.tsx?$/.test(path) || path.endsWith(".d.ts")) {
      continue;
    }
    const key = path.replace(/\.tsx?$/, "").toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), path]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

function sourceModules(directory: string, root = directory): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceModules(path, root) : [relative(root, path)];
  });
}

test("detects the original case-insensitive .ts/.tsx resolution collision on any OS", () => {
  expect(ambiguousModules(["Players.tsx", "players.ts"])).toEqual([["Players.tsx", "players.ts"]]);
  expect(ambiguousModules(["PlayersPage.tsx", "players.ts", "players.test.ts"])).toEqual([]);
});

test("TypeScript resolves the renamed page correctly on a simulated case-insensitive host", () => {
  const files = new Map([
    ["/virtual/src/players.ts", "export const helper = true;"],
    ["/virtual/src/players.tsx", "export default function Players() {}"],
    ["/virtual/src/playerspage.tsx", "export default function PlayersPage() {}"],
  ]);
  const host: ts.ModuleResolutionHost = {
    useCaseSensitiveFileNames: false,
    fileExists: (path) => files.has(path.toLowerCase()),
    readFile: (path) => files.get(path.toLowerCase()),
  };
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const resolve = (name: string) =>
    ts.resolveModuleName(name, "/virtual/src/App.tsx", options, host).resolvedModule
      ?.resolvedFileName;
  // Reproduce why ./Players selected the helper first despite Players.tsx existing.
  expect(resolve("./Players")).toBe("/virtual/src/Players.ts");
  expect(resolve("./PlayersPage")).toBe("/virtual/src/PlayersPage.tsx");
});

test("all website source module basenames are portable to case-insensitive filesystems", () => {
  const directory = fileURLToPath(new URL(".", import.meta.url));
  expect(ambiguousModules(sourceModules(directory))).toEqual([]);
});
