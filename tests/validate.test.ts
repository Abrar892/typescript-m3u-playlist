import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { parsePlaylist } from "../src/parser";
import { validatePlaylist, hasErrors } from "../src/validate";
import { BROKEN, HLS_MASTER, HLS_MEDIA, NO_HEADER, SIMPLE } from "./fixtures";

function codes(issues: ReturnType<typeof validatePlaylist>): string[] {
  return issues.map((i) => i.code);
}

describe("validatePlaylist", () => {
  it("passes a clean playlist with no issues", () => {
    const issues = validatePlaylist(parsePlaylist(SIMPLE));
    assert.deepEqual(issues, []);
    assert.equal(hasErrors(issues), false);
  });

  it("errors when the #EXTM3U header is missing", () => {
    const issues = validatePlaylist(parsePlaylist(NO_HEADER));
    assert.ok(codes(issues).includes("missing-extm3u"));
    assert.equal(hasErrors(issues), true);
  });

  it("errors on an empty playlist", () => {
    const issues = validatePlaylist(parsePlaylist("#EXTM3U\n"));
    assert.ok(codes(issues).includes("empty-playlist"));
  });

  it("warns on duplicate URIs", () => {
    const issues = validatePlaylist(parsePlaylist(BROKEN));
    const dups = issues.filter((i) => i.code === "duplicate-uri");
    assert.equal(dups.length, 1);
    assert.equal(dups[0].severity, "warning");
    assert.equal(dups[0].line, 10);
  });

  it("does not warn about a missing title on HLS segments", () => {
    const issues = validatePlaylist(parsePlaylist(HLS_MEDIA));
    assert.deepEqual(issues, []);
  });

  it("warns about a missing title on a plain M3U entry", () => {
    const issues = validatePlaylist(
      parsePlaylist("#EXTM3U\n#EXTINF:120,\n/music/x.mp3\n"),
    );
    assert.ok(codes(issues).includes("missing-title"));
  });

  it("warns when an entry has no EXTINF line", () => {
    const issues = validatePlaylist(
      parsePlaylist("#EXTM3U\n/music/plain.mp3\n"),
    );
    assert.ok(codes(issues).includes("missing-extinf"));
    assert.equal(hasErrors(issues), false);
  });

  it("warns when a segment exceeds the target duration", () => {
    const issues = validatePlaylist(
      parsePlaylist(
        "#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:9.5,\nseg.ts\n",
      ),
    );
    assert.ok(codes(issues).includes("duration-exceeds-target"));
  });

  it("warns on a master playlist that also has media entries", () => {
    const issues = validatePlaylist(
      parsePlaylist(HLS_MASTER + "#EXTINF:10,Stray\nstray.ts\n"),
    );
    assert.ok(codes(issues).includes("mixed-playlist"));
  });

  it("warns on a variant without BANDWIDTH", () => {
    const issues = validatePlaylist(
      parsePlaylist("#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=640x360\nlow.m3u8\n"),
    );
    assert.ok(codes(issues).includes("variant-no-bandwidth"));
  });

  it("errors on a negative duration other than -1", () => {
    const issues = validatePlaylist(
      parsePlaylist("#EXTM3U\n#EXTINF:-5,Bad\n/a.mp3\n"),
    );
    assert.ok(codes(issues).includes("invalid-duration"));
    assert.equal(hasErrors(issues), true);
  });

  it("checks local files only when --check-files is on", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "m3uplay-"));
    try {
      fs.writeFileSync(path.join(dir, "exists.mp3"), "");
      const text = "#EXTM3U\n#EXTINF:10,Exists\nexists.mp3\n#EXTINF:10,Missing\ngone.mp3\n";
      const pl = parsePlaylist(text);
      const without = validatePlaylist(pl);
      assert.ok(!codes(without).includes("missing-file"));
      const withCheck = validatePlaylist(pl, { checkFiles: true, baseDir: dir });
      const missing = withCheck.filter((i) => i.code === "missing-file");
      assert.equal(missing.length, 1);
      assert.ok(missing[0].message.includes("gone.mp3"));
      assert.equal(missing[0].severity, "error");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not check remote URLs even with --check-files", () => {
    const remoteOnly =
      "#EXTM3U\n#EXTINF:-1,One\nhttp://example.com/one\n#EXTINF:-1,Two\nhttps://example.com/two\n";
    const issues = validatePlaylist(parsePlaylist(remoteOnly), { checkFiles: true });
    assert.deepEqual(issues, []);
  });
});
