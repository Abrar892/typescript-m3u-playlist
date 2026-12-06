import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseAttributeList,
  basenameOf,
  parsePlaylist,
} from "../src/parser";
import {
  BROKEN,
  CRLF_BOM,
  HLS_MASTER,
  HLS_MEDIA,
  PLAIN_LIST,
  QUOTED_COMMA_TITLE,
  SIMPLE,
  WITH_GROUPS,
} from "./fixtures";

describe("parseAttributeList", () => {
  it("parses quoted values containing commas", () => {
    const attrs = parseAttributeList('tvg-id="ch1" group-title="News, World"');
    assert.equal(attrs["tvg-id"], "ch1");
    assert.equal(attrs["group-title"], "News, World");
  });

  it("parses unquoted values", () => {
    const attrs = parseAttributeList("BANDWIDTH=1280000,RESOLUTION=640x360");
    assert.equal(attrs["BANDWIDTH"], "1280000");
    assert.equal(attrs["RESOLUTION"], "640x360");
  });

  it("parses an empty string to an empty object", () => {
    assert.deepEqual(parseAttributeList(""), {});
  });

  it("skips bare tokens without '='", () => {
    const attrs = parseAttributeList('junk,good="yes"');
    assert.equal(attrs["good"], "yes");
    assert.equal(attrs["junk"], undefined);
  });
});

describe("basenameOf", () => {
  it("strips directories, query and fragment", () => {
    assert.equal(basenameOf("http://x.com/music/song.mp3?token=1#frag"), "song.mp3");
  });

  it("decodes percent-encoding", () => {
    assert.equal(basenameOf("/music/My%20Song.mp3"), "My Song.mp3");
  });
});

describe("parsePlaylist — plain M3U", () => {
  it("parses the header and its attributes", () => {
    const pl = parsePlaylist(SIMPLE);
    assert.equal(pl.header.present, true);
    assert.equal(pl.header.attributes["x-tvg-url"], "https://example.com/epg.xml");
    assert.equal(pl.isMaster, false);
    assert.deepEqual(pl.issues, []);
  });

  it("parses EXTINF duration, title and attributes", () => {
    const pl = parsePlaylist(SIMPLE);
    assert.equal(pl.entries.length, 3);
    const [cnn, song, rock] = pl.entries;
    assert.equal(cnn.duration, -1);
    assert.equal(cnn.title, "CNN International");
    assert.equal(cnn.attributes["tvg-id"], "cnn");
    assert.equal(cnn.attributes["tvg-logo"], "cnn.png");
    assert.equal(cnn.group, "News");
    assert.equal(cnn.uri, "http://stream.example.com/cnn.m3u8");
    assert.equal(song.duration, 214.5);
    assert.equal(song.title, "Artist One - Song One");
    assert.equal(rock.duration, 180);
    assert.equal(rock.group, "Rock");
  });

  it("applies #EXTGRP to following entries", () => {
    const pl = parsePlaylist(WITH_GROUPS);
    assert.equal(pl.entries[0].group, "News");
    assert.equal(pl.entries[1].group, "Music");
  });

  it("falls back to the URI basename when there is no EXTINF", () => {
    const pl = parsePlaylist(PLAIN_LIST);
    assert.equal(pl.entries[0].title, "a.mp3");
    assert.equal(pl.entries[0].duration, null);
    assert.equal(pl.entries[0].extinfLine, null);
  });

  it("keeps commas inside quoted attribute values out of the title", () => {
    const pl = parsePlaylist(QUOTED_COMMA_TITLE);
    assert.equal(pl.entries[0].attributes["group-title"], "News, World");
    assert.equal(pl.entries[0].title, "Evening News, Live");
  });

  it("handles a BOM and CRLF line endings", () => {
    const pl = parsePlaylist(CRLF_BOM);
    assert.equal(pl.header.present, true);
    assert.equal(pl.entries.length, 1);
    assert.equal(pl.entries[0].title, "Title, With Comma");
    assert.equal(pl.entries[0].duration, 120);
  });

  it("ignores blank lines and plain comments", () => {
    const pl = parsePlaylist("#EXTM3U\n\n# just a comment\n\n#EXTINF:10,One\n/a.mp3\n");
    assert.equal(pl.entries.length, 1);
    assert.deepEqual(pl.issues, []);
  });
});

describe("parsePlaylist — HLS", () => {
  it("parses master-playlist variants with bandwidth and resolution", () => {
    const pl = parsePlaylist(HLS_MASTER);
    assert.equal(pl.isMaster, true);
    assert.equal(pl.variants.length, 3);
    assert.equal(pl.variants[0].bandwidth, 1280000);
    assert.equal(pl.variants[0].resolution, "640x360");
    assert.equal(pl.variants[0].codecs, "avc1.4d401e,mp4a.40.2");
    assert.equal(pl.variants[1].audio, "audio-en");
    assert.equal(pl.variants[2].frameRate, 60);
    assert.equal(pl.variants[2].uri, "high.m3u8");
    assert.equal(pl.entries.length, 0);
  });

  it("parses EXT-X-MEDIA renditions", () => {
    const pl = parsePlaylist(HLS_MASTER);
    assert.equal(pl.media.length, 1);
    assert.equal(pl.media[0].type, "AUDIO");
    assert.equal(pl.media[0].groupId, "audio-en");
    assert.equal(pl.media[0].name, "English");
    assert.equal(pl.media[0].isDefault, true);
  });

  it("parses media-playlist tags and encryption key", () => {
    const pl = parsePlaylist(HLS_MEDIA);
    assert.equal(pl.header.version, 3);
    assert.equal(pl.header.targetDuration, 10);
    assert.equal(pl.header.mediaSequence, 0);
    assert.equal(pl.header.playlistType, "VOD");
    assert.equal(pl.header.endList, true);
    assert.equal(pl.header.key?.["METHOD"], "AES-128");
    assert.equal(pl.entries.length, 2);
    assert.equal(pl.entries[0].duration, 9.009);
    assert.equal(pl.entries[0].title, "");
    assert.deepEqual(pl.issues, []);
  });
});

describe("parsePlaylist — malformed input", () => {
  it("reports orphan EXTINF lines as errors", () => {
    const pl = parsePlaylist(BROKEN);
    const orphans = pl.issues.filter((i) => i.code === "orphan-extinf");
    assert.equal(orphans.length, 2);
    assert.equal(orphans[0].severity, "error");
    // The second EXTINF still yields its entry.
    assert.equal(pl.entries[0].title, "Orphaned By Next Extinf");
    assert.equal(pl.entries[0].duration, 200);
  });

  it("reports a non-numeric EXTINF duration and keeps parsing", () => {
    const pl = parsePlaylist(BROKEN);
    const bad = pl.issues.find((i) => i.code === "invalid-extinf");
    assert.ok(bad);
    assert.equal(bad.severity, "error");
    // The URI after the bad EXTINF becomes a plain entry.
    const entry = pl.entries.find((e) => e.uri === "/music/bad.mp3");
    assert.ok(entry);
    assert.equal(entry.duration, null);
  });

  it("warns on unknown directives instead of failing", () => {
    const pl = parsePlaylist("#EXTM3U\n#EXTFOO:bar\n#EXTINF:10,One\n/a.mp3\n");
    assert.equal(pl.entries.length, 1);
    assert.equal(pl.issues.length, 1);
    assert.equal(pl.issues[0].code, "unknown-directive");
    assert.equal(pl.issues[0].severity, "warning");
  });

  it("warns on an invalid version number", () => {
    const pl = parsePlaylist("#EXTM3U\n#EXT-X-VERSION:banana\n#EXTINF:10,One\n/a.mp3\n");
    assert.equal(pl.issues[0].code, "invalid-version");
  });

  it("reports an orphan EXT-X-STREAM-INF", () => {
    const pl = parsePlaylist("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\n");
    const orphan = pl.issues.find((i) => i.code === "orphan-stream-inf");
    assert.ok(orphan);
    assert.equal(orphan.severity, "error");
  });
});
