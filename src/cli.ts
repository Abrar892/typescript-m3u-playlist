#!/usr/bin/env node
/**
 * m3uplay — M3U/M3U8 playlist parser and validator CLI.
 *
 *   m3uplay parse <file> [--json]        list entries and variants
 *   m3uplay validate <file> [--check-files] [--strict] [--json]
 *   m3uplay stats <file> [--json]        aggregate statistics
 *   m3uplay convert <file> --to json|csv [--out <file>]
 *
 * <file> may be "-" to read from stdin. Exit codes: 0 ok, 1 usage error,
 * 2 validation failed, 3 input file unreadable.
 */
import * as fs from "fs";
import * as path from "path";
import { parsePlaylist } from "./parser";
import { validatePlaylist, hasErrors } from "./validate";
import { computeStats } from "./stats";
import {
  entriesToCsv,
  formatEntriesText,
  formatIssuesText,
  formatStatsText,
  playlistToJson,
} from "./format";

const VERSION = "1.0.0";

const USAGE = `m3uplay ${VERSION} — M3U/M3U8 playlist parser and validator

Usage:
  m3uplay parse <file> [--json]
  m3uplay validate <file> [--check-files] [--strict] [--json]
  m3uplay stats <file> [--json]
  m3uplay convert <file> --to json|csv [--out <file>]

Options:
  --json         emit machine-readable JSON instead of text
  --check-files  validate: also check that local entry files exist
  --strict       validate: treat warnings as failures
  --to json|csv  convert: output format (required)
  --out <file>   convert: write to a file instead of stdout
  -h, --help     show this help
  --version      print the version

<file> may be "-" to read from stdin. Exit codes: 0 ok, 1 usage error,
2 validation failed, 3 input unreadable.
`;

interface Flags {
  json: boolean;
  checkFiles: boolean;
  strict: boolean;
  to: string | null;
  out: string | null;
  help: boolean;
  version: boolean;
}

function parseFlags(args: string[]): { positional: string[]; flags: Flags } {
  const flags: Flags = {
    json: false,
    checkFiles: false,
    strict: false,
    to: null,
    out: null,
    help: false,
    version: false,
  };
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") flags.json = true;
    else if (a === "--check-files") flags.checkFiles = true;
    else if (a === "--strict") flags.strict = true;
    else if (a === "--help" || a === "-h") flags.help = true;
    else if (a === "--version") flags.version = true;
    else if (a === "--to") {
      i++;
      if (i >= args.length) fail("--to requires a value (json|csv)");
      flags.to = args[i];
    } else if (a === "--out") {
      i++;
      if (i >= args.length) fail("--out requires a file path");
      flags.out = args[i];
    } else if (a.startsWith("--")) {
      fail(`Unknown option: ${a}`);
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function fail(message: string): never {
  process.stderr.write(`m3uplay: ${message}\n`);
  process.stderr.write("Run `m3uplay --help` for usage.\n");
  process.exit(1);
}

function readInput(file: string): string {
  if (file === "-") {
    return fs.readFileSync(0, "utf-8");
  }
  try {
    return fs.readFileSync(file, "utf-8");
  } catch (err) {
    process.stderr.write(
      `m3uplay: cannot read ${file}: ${(err as Error).message}\n`,
    );
    process.exit(3);
  }
}

function main(): void {
  const argv = process.argv.slice(2);
  const { positional, flags } = parseFlags(argv);

  if (flags.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (flags.help || positional.length === 0) {
    process.stdout.write(USAGE);
    return;
  }

  const command = positional[0];
  if (!["parse", "validate", "stats", "convert"].includes(command)) {
    fail(`Unknown command: ${command}`);
  }
  const file = positional[1];
  if (!file) fail(`${command} requires a playlist file`);
  if (positional.length > 2) fail(`Unexpected extra argument: ${positional[2]}`);

  const text = readInput(file);
  const playlist = parsePlaylist(text);

  if (command === "parse") {
    process.stdout.write(flags.json ? playlistToJson(playlist) : formatEntriesText(playlist));
    return;
  }

  if (command === "stats") {
    const stats = computeStats(playlist);
    process.stdout.write(flags.json ? JSON.stringify(stats, null, 2) + "\n" : formatStatsText(stats));
    return;
  }

  if (command === "validate") {
    const baseDir = file === "-" ? process.cwd() : path.dirname(path.resolve(file));
    const issues = validatePlaylist(playlist, {
      checkFiles: flags.checkFiles,
      baseDir,
    });
    if (flags.json) {
      process.stdout.write(JSON.stringify({ valid: !hasErrors(issues), issues }, null, 2) + "\n");
    } else {
      process.stdout.write(formatIssuesText(issues));
    }
    const failed = hasErrors(issues) || (flags.strict && issues.length > 0);
    process.exit(failed ? 2 : 0);
  }

  // convert
  if (!flags.to || !["json", "csv"].includes(flags.to)) {
    fail("convert requires --to json|csv");
  }
  const output = flags.to === "json" ? playlistToJson(playlist) : entriesToCsv(playlist);
  if (flags.out) {
    fs.writeFileSync(flags.out, output, "utf-8");
  } else {
    process.stdout.write(output);
  }
}

main();
