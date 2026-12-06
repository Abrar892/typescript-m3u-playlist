import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePlaylist } from "../src/parser";
import { computeStats, formatDuration } from "../src/stats";
import {
  entriesToCsv,
  formatEntriesText,
  formatIssuesText,
  formatStatsText,
  playlistToJson,
} from "../src/format";
import { HLS_MASTER, SIMPLE, WITH_GROUPS } from "./fixtures";

describe("computeStats", () => {
  it("aggregates durations, groups and remote/local counts", () => {
    const stats = computeStats(parsePlaylist(SIMPLE));
    assert.equal(stats.entries, 3);
    assert.equal(stats.variants, 0);
    assert.equal(stats.totalDurationSeconds, 394.5);
    assert.equal(stats.liveEntries, 1);
    assert.equal(stats.unknownDurationEntries, 0);
    assert.equal(stats.remoteEntries, 1);
    assert.equal(stats.localEntries, 2);
    assert.equal(stats.uniqueUris, 3);
    assert.equal(stats.duplicateUris, 0);
    assert.deepEqual(stats.groups, { News: 1, Rock: 1 });
    assert.equal(stats.averageDurationSeconds, 197.25);
    assert.equal(stats.longestEntry?.title, "Artist One - Song One");
    assert.equal(stats.longestEntry?.duration, 214.5);
  });

  it("counts variants and ignores them in entry stats", () => {
    const stats = computeStats(parsePlaylist(HLS_MASTER));
    assert.equal(stats.entries, 0);
    assert.equal(stats.variants, 3);
    assert.equal(stats.totalDurationSeconds, 0);
    assert.equal(stats.averageDurationSeconds, null);
    assert.equal(stats.longestEntry, null);
  });

  it("counts EXTGRP groups", () => {
    const stats = computeStats(parsePlaylist(WITH_GROUPS));
    assert.deepEqual(stats.groups, { News: 1, Music: 1 });
  });

  it("counts duplicates and unknown durations", () => {
    const pl = parsePlaylist("#EXTM3U\n/a.mp3\n/a.mp3\n#EXTINF:-1,Live\nhttp://x/live\n");
    const stats = computeStats(pl);
    assert.equal(stats.duplicateUris, 1);
    assert.equal(stats.uniqueUris, 2);
    assert.equal(stats.unknownDurationEntries, 2);
    assert.equal(stats.liveEntries, 1);
  });
});

describe("formatDuration", () => {
  it("formats under an hour as M:SS", () => {
    assert.equal(formatDuration(65), "1:05");
    assert.equal(formatDuration(9), "0:09");
  });

  it("formats over an hour as H:MM:SS", () => {
    assert.equal(formatDuration(3723), "1:02:03");
  });

  it("rounds to the nearest second", () => {
    assert.equal(formatDuration(214.5), "3:35");
  });
});

describe("format", () => {
  it("renders entries as readable text", () => {
    const text = formatEntriesText(parsePlaylist(SIMPLE));
    assert.match(text, /Playlist: 3 entries, 0 variants/);
    assert.match(text, /LIVE\s+CNN International \[News\]/);
    assert.match(text, /3:35\s+Artist One - Song One/);
    assert.match(text, /http:\/\/stream\.example\.com\/cnn\.m3u8/);
  });

  it("renders stats as readable text", () => {
    const text = formatStatsText(computeStats(parsePlaylist(SIMPLE)));
    assert.match(text, /Total duration:\s+6:35 \(394\.5s\)/);
    assert.match(text, /Live entries:\s+1/);
    assert.match(text, /News: 1/);
  });

  it("serialises a playlist to JSON with all sections", () => {
    const json = JSON.parse(playlistToJson(parsePlaylist(HLS_MASTER)));
    assert.equal(json.isMaster, true);
    assert.equal(json.variants.length, 3);
    assert.equal(json.entries.length, 0);
    assert.equal(json.header.version, 3);
  });

  it("exports entries as RFC 4180 CSV with quoting", () => {
    const csv = entriesToCsv(
      parsePlaylist('#EXTM3U\n#EXTINF:120,Title, With "Quotes"\n/a.mp3\n'),
    );
    const lines = csv.trim().split("\n");
    assert.equal(lines[0], "uri,title,duration_seconds,group");
    assert.equal(lines[1], '/a.mp3,"Title, With ""Quotes""",120,');
  });

  it("renders an empty issue list as a clean bill of health", () => {
    assert.equal(formatIssuesText([]), "No issues found.\n");
  });

  it("renders issues with severity, line and code", () => {
    const text = formatIssuesText([
      { severity: "error", code: "missing-extm3u", message: "no header", line: 1 },
      { severity: "warning", code: "duplicate-uri", message: "dup", line: null },
    ]);
    assert.match(text, /ERROR line 1: \[missing-extm3u\] no header/);
    assert.match(text, /WARNING \[duplicate-uri\] dup/);
  });
});
