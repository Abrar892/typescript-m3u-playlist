import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SIMPLE } from "./fixtures";

const CLI = path.join(__dirname, "..", "src", "cli.js");

let dir: string;
let playlist: string;

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "m3uplay-cli-"));
  playlist = path.join(dir, "test.m3u");
  fs.writeFileSync(playlist, SIMPLE);
});

after(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[], stdinText?: string): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    if (stdinText !== undefined) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

describe("CLI", () => {
  it("parse lists entries as text", async () => {
    const r = await run(["parse", playlist]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /Playlist: 3 entries/);
    assert.match(r.stdout, /CNN International/);
  });

  it("parse --json emits a parseable playlist", async () => {
    const r = await run(["parse", playlist, "--json"]);
    assert.equal(r.code, 0);
    const json = JSON.parse(r.stdout);
    assert.equal(json.entries.length, 3);
    assert.equal(json.entries[0].title, "CNN International");
  });

  it("stats reports totals as text and JSON", async () => {
    const text = await run(["stats", playlist]);
    assert.equal(text.code, 0);
    assert.match(text.stdout, /Total duration:\s+6:35/);
    const json = await run(["stats", playlist, "--json"]);
    assert.equal(JSON.parse(json.stdout).entries, 3);
  });

  it("validate passes a clean playlist with exit 0", async () => {
    const r = await run(["validate", playlist]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /No issues found/);
  });

  it("validate fails with exit 2 on a playlist with errors", async () => {
    const bad = path.join(dir, "bad.m3u");
    fs.writeFileSync(bad, "#EXTINF:10,No Header\n/a.mp3\n");
    const r = await run(["validate", bad]);
    assert.equal(r.code, 2);
    assert.match(r.stdout, /missing-extm3u/);
  });

  it("validate --strict fails on warnings too", async () => {
    const dup = path.join(dir, "dup.m3u");
    fs.writeFileSync(dup, "#EXTM3U\n/a.mp3\n/a.mp3\n");
    const lax = await run(["validate", dup]);
    assert.equal(lax.code, 0);
    const strict = await run(["validate", dup, "--strict"]);
    assert.equal(strict.code, 2);
  });

  it("validate --json reports a valid flag", async () => {
    const r = await run(["validate", playlist, "--json"]);
    assert.equal(JSON.parse(r.stdout).valid, true);
  });

  it("convert --to csv writes entry rows", async () => {
    const r = await run(["convert", playlist, "--to", "csv"]);
    assert.equal(r.code, 0);
    const lines = r.stdout.trim().split("\n");
    assert.equal(lines[0], "uri,title,duration_seconds,group");
    assert.equal(lines.length, 4);
  });

  it("convert --to json --out writes a file", async () => {
    const out = path.join(dir, "out.json");
    const r = await run(["convert", playlist, "--to", "json", "--out", out]);
    assert.equal(r.code, 0);
    assert.equal(r.stdout, "");
    assert.equal(JSON.parse(fs.readFileSync(out, "utf-8")).entries.length, 3);
  });

  it("reads a playlist from stdin with '-'", async () => {
    const r = await run(["stats", "-"], SIMPLE);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /Entries:\s+3/);
  });

  it("exits 3 when the input file does not exist", async () => {
    const r = await run(["parse", path.join(dir, "nope.m3u")]);
    assert.equal(r.code, 3);
    assert.match(r.stderr, /cannot read/);
  });

  it("exits 1 on an unknown command", async () => {
    const r = await run(["frobnicate", playlist]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Unknown command/);
  });

  it("prints help with --help and no arguments", async () => {
    const help = await run(["--help"]);
    assert.equal(help.code, 0);
    assert.match(help.stdout, /Usage:/);
    const bare = await run([]);
    assert.match(bare.stdout, /Usage:/);
  });

  it("prints the version", async () => {
    const r = await run(["--version"]);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /^\d+\.\d+\.\d+\n$/);
  });
});
