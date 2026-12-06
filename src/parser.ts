/**
 * Line-based M3U / M3U8 playlist parser.
 *
 * Handles plain M3U (extended #EXTM3U / #EXTINF / #EXTGRP) and HLS playlists
 * (#EXT-X-VERSION, #EXT-X-TARGETDURATION, #EXT-X-STREAM-INF master playlists,
 * #EXT-X-MEDIA, #EXT-X-KEY). The parser never throws on malformed input: every
 * problem is reported as a PlaylistIssue so callers can decide how strict to be.
 */
import {
  Attributes,
  HlsMedia,
  HlsVariant,
  ParseIssue,
  Playlist,
  PlaylistEntry,
} from "./types";

/** Split a `key=value,key="quoted, value"` list, respecting double quotes. */
export function parseAttributeList(input: string): Attributes {
  const out: Attributes = {};
  let i = 0;
  const n = input.length;
  while (i < n) {
    // Skip separators and whitespace between attributes.
    while (i < n && (input[i] === "," || input[i] === " " || input[i] === "\t")) i++;
    if (i >= n) break;
    // Read the key up to '='.
    const keyStart = i;
    while (i < n && input[i] !== "=" && input[i] !== ",") i++;
    const key = input.slice(keyStart, i).trim();
    if (i >= n || input[i] !== "=" || key === "") {
      // Bare token with no '=' — skip to the next comma.
      while (i < n && input[i] !== ",") i++;
      continue;
    }
    i++; // consume '='
    let value: string;
    if (input[i] === '"') {
      i++; // opening quote
      const valStart = i;
      while (i < n && input[i] !== '"') i++;
      value = input.slice(valStart, i);
      if (i < n) i++; // closing quote
    } else {
      const valStart = i;
      while (i < n && input[i] !== ",") i++;
      value = input.slice(valStart, i).trim();
    }
    out[key] = value;
  }
  return out;
}

/** Split `attrs,title` at the first comma that is not inside double quotes. */
function splitAttrsAndTitle(rest: string): { attrs: string; title: string } {
  let inQuotes = false;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === "," && !inQuotes) {
      return { attrs: rest.slice(0, i), title: rest.slice(i + 1) };
    }
  }
  return { attrs: rest, title: "" };
}

/** Basename of a URI, without query string or fragment — used as fallback title. */
export function basenameOf(uri: string): string {
  const clean = uri.split(/[?#]/, 1)[0];
  const parts = clean.split("/").filter((p) => p !== "");
  const last = parts.length > 0 ? parts[parts.length - 1] : clean;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

interface PendingExtinf {
  duration: number | null;
  title: string;
  attributes: Attributes;
  line: number;
}

interface PendingVariant {
  attributes: Attributes;
  line: number;
}

export function parsePlaylist(text: string): Playlist {
  const playlist: Playlist = {
    header: {
      present: false,
      attributes: {},
      version: null,
      targetDuration: null,
      mediaSequence: null,
      playlistType: null,
      endList: false,
      key: null,
    },
    entries: [],
    variants: [],
    media: [],
    isMaster: false,
    issues: [],
  };

  const issues: ParseIssue[] = playlist.issues;
  const error = (code: string, message: string, line: number | null) =>
    issues.push({ severity: "error", code, message, line });
  const warn = (code: string, message: string, line: number | null) =>
    issues.push({ severity: "warning", code, message, line });

  // Strip a UTF-8 BOM and split on any line ending.
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r\n|\n|\r/);

  let pendingExtinf: PendingExtinf | null = null;
  let pendingVariant: PendingVariant | null = null;
  let currentGroup: string | null = null;

  const orphanExtinf = (p: PendingExtinf) => {
    error(
      "orphan-extinf",
      `#EXTINF on line ${p.line} has no following media URI`,
      p.line,
    );
  };

  const flushPendingExtinf = () => {
    if (pendingExtinf) {
      orphanExtinf(pendingExtinf);
      pendingExtinf = null;
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const raw = lines[idx];
    const line = raw.trim();
    if (line === "") continue;

    if (line.startsWith("#")) {
      // ---- directives ----
      if (line.startsWith("#EXTM3U")) {
        if (lineNo === 1 || !playlist.header.present) {
          playlist.header.present = true;
          playlist.header.attributes = parseAttributeList(
            line.slice("#EXTM3U".length).trim(),
          );
        } else {
          warn("duplicate-extm3u", "Duplicate #EXTM3U header ignored", lineNo);
        }
        continue;
      }

      if (line.startsWith("#EXTINF:")) {
        if (pendingExtinf) orphanExtinf(pendingExtinf);
        const rest = line.slice("#EXTINF:".length);
        const m = rest.match(/^(-?\d+(?:\.\d+)?)(.*)$/s);
        if (!m) {
          error("invalid-extinf", `#EXTINF has no numeric duration: ${line}`, lineNo);
          pendingExtinf = null;
          continue;
        }
        const duration = Number(m[1]);
        const { attrs, title } = splitAttrsAndTitle(m[2].trim());
        const attributes = parseAttributeList(attrs);
        pendingExtinf = {
          duration: Number.isFinite(duration) ? duration : null,
          title: title.trim(),
          attributes,
          line: lineNo,
        };
        if (pendingExtinf.duration === null) {
          error("invalid-extinf", `#EXTINF duration is not a number: ${line}`, lineNo);
        }
        continue;
      }

      if (line.startsWith("#EXTGRP:")) {
        currentGroup = line.slice("#EXTGRP:".length).trim() || null;
        continue;
      }

      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        flushPendingExtinf();
        pendingVariant = {
          attributes: parseAttributeList(line.slice("#EXT-X-STREAM-INF:".length)),
          line: lineNo,
        };
        playlist.isMaster = true;
        continue;
      }

      if (line.startsWith("#EXT-X-MEDIA:")) {
        const attrs = parseAttributeList(line.slice("#EXT-X-MEDIA:".length));
        const media: HlsMedia = {
          type: attrs["TYPE"] ?? "",
          groupId: attrs["GROUP-ID"] ?? null,
          name: attrs["NAME"] ?? null,
          uri: attrs["URI"] ?? null,
          isDefault: (attrs["DEFAULT"] ?? "").toUpperCase() === "YES",
        };
        playlist.media.push(media);
        continue;
      }

      if (line.startsWith("#EXT-X-KEY:")) {
        playlist.header.key = parseAttributeList(line.slice("#EXT-X-KEY:".length));
        continue;
      }

      if (line.startsWith("#EXT-X-VERSION:")) {
        const v = Number(line.slice("#EXT-X-VERSION:".length).trim());
        if (Number.isInteger(v) && v > 0) playlist.header.version = v;
        else warn("invalid-version", `#EXT-X-VERSION is not a positive integer: ${line}`, lineNo);
        continue;
      }

      if (line.startsWith("#EXT-X-TARGETDURATION:")) {
        const v = Number(line.slice("#EXT-X-TARGETDURATION:".length).trim());
        if (Number.isInteger(v) && v > 0) playlist.header.targetDuration = v;
        else warn("invalid-target-duration", `#EXT-X-TARGETDURATION is not a positive integer: ${line}`, lineNo);
        continue;
      }

      if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
        const v = Number(line.slice("#EXT-X-MEDIA-SEQUENCE:".length).trim());
        if (Number.isInteger(v) && v >= 0) playlist.header.mediaSequence = v;
        else warn("invalid-media-sequence", `#EXT-X-MEDIA-SEQUENCE is not a non-negative integer: ${line}`, lineNo);
        continue;
      }

      if (line === "#EXT-X-ENDLIST") {
        playlist.header.endList = true;
        continue;
      }

      if (line.startsWith("#EXT-X-PLAYLIST-TYPE:")) {
        playlist.header.playlistType = line
          .slice("#EXT-X-PLAYLIST-TYPE:".length)
          .trim();
        continue;
      }

      if (line.startsWith("#EXT-X-")) {
        warn("unknown-hls-tag", `Unrecognised HLS tag ignored: ${line}`, lineNo);
        continue;
      }

      if (
        line.startsWith("#EXTVLCOPT") ||
        line.startsWith("#EXTALB") ||
        line.startsWith("#EXTART") ||
        line.startsWith("#PLAYLIST")
      ) {
        // Known non-essential directives: recognised, deliberately ignored.
        continue;
      }

      if (line.startsWith("#EXT")) {
        warn("unknown-directive", `Unrecognised directive ignored: ${line}`, lineNo);
        continue;
      }

      // Plain '#' comments are ignored.
      continue;
    }

    // ---- a URI line ----
    if (pendingVariant) {
      const attrs = pendingVariant.attributes;
      const bandwidth = attrs["BANDWIDTH"] ? Number(attrs["BANDWIDTH"]) : null;
      const frameRate = attrs["FRAME-RATE"] ? Number(attrs["FRAME-RATE"]) : null;
      const variant: HlsVariant = {
        uri: line,
        bandwidth: bandwidth !== null && Number.isFinite(bandwidth) ? bandwidth : null,
        resolution: attrs["RESOLUTION"] ?? null,
        codecs: attrs["CODECS"] ?? null,
        frameRate: frameRate !== null && Number.isFinite(frameRate) ? frameRate : null,
        audio: attrs["AUDIO"] ?? null,
        line: pendingVariant.line,
      };
      if (attrs["BANDWIDTH"] && variant.bandwidth === null) {
        warn("invalid-bandwidth", `#EXT-X-STREAM-INF BANDWIDTH is not a number: ${attrs["BANDWIDTH"]}`, pendingVariant.line);
      }
      playlist.variants.push(variant);
      pendingVariant = null;
      continue;
    }

    const entry: PlaylistEntry = {
      uri: line,
      title: "",
      duration: null,
      attributes: {},
      group: currentGroup,
      line: lineNo,
      extinfLine: null,
    };
    if (pendingExtinf) {
      entry.duration = pendingExtinf.duration;
      entry.title = pendingExtinf.title;
      entry.attributes = pendingExtinf.attributes;
      entry.extinfLine = pendingExtinf.line;
      if (pendingExtinf.attributes["group-title"]) {
        entry.group = pendingExtinf.attributes["group-title"];
      }
      pendingExtinf = null;
    } else {
      // No #EXTINF: title falls back to the URI basename.
      entry.title = basenameOf(entry.uri);
    }
    playlist.entries.push(entry);
  }

  flushPendingExtinf();
  if (pendingVariant) {
    error(
      "orphan-stream-inf",
      `#EXT-X-STREAM-INF on line ${pendingVariant.line} has no following variant URI`,
      pendingVariant.line,
    );
  }

  return playlist;
}
