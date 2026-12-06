/**
 * Semantic validation of a parsed playlist.
 *
 * Parsing reports syntax problems; validation reports meaning problems:
 * missing header, duplicates, dangling references, HLS rule violations and
 * (optionally) local files that do not exist on disk.
 */
import * as fs from "fs";
import * as path from "path";
import { ParseIssue, Playlist } from "./types";

export interface ValidateOptions {
  /** When true, local (non-URL) entry URIs are checked against the filesystem. */
  checkFiles?: boolean;
  /** Directory local URIs are resolved against (defaults to process.cwd()). */
  baseDir?: string;
}

const HTTP_RE = /^https?:\/\//i;

function isRemote(uri: string): boolean {
  return HTTP_RE.test(uri) || uri.startsWith("rtmp://") || uri.startsWith("rtsp://");
}

export function validatePlaylist(
  playlist: Playlist,
  opts: ValidateOptions = {},
): ParseIssue[] {
  const issues: ParseIssue[] = [...playlist.issues];
  const error = (code: string, message: string, line: number | null) =>
    issues.push({ severity: "error", code, message, line });
  const warn = (code: string, message: string, line: number | null) =>
    issues.push({ severity: "warning", code, message, line });

  if (!playlist.header.present) {
    error("missing-extm3u", "Playlist does not start with a #EXTM3U header", 1);
  }

  if (playlist.entries.length === 0 && playlist.variants.length === 0) {
    error("empty-playlist", "Playlist contains no entries or variants", null);
  }

  // Duplicates: same URI listed twice usually means a copy-paste slip.
  const seen = new Map<string, number>();
  for (const entry of playlist.entries) {
    const first = seen.get(entry.uri);
    if (first !== undefined) {
      warn(
        "duplicate-uri",
        `URI appears more than once (first on line ${first}): ${entry.uri}`,
        entry.line,
      );
    } else {
      seen.set(entry.uri, entry.line);
    }
  }

  for (const entry of playlist.entries) {
    if (entry.duration !== null && entry.duration < -1) {
      error(
        "invalid-duration",
        `Negative duration other than -1 (live): ${entry.duration}`,
        entry.extinfLine ?? entry.line,
      );
    }
    if (entry.duration !== null && entry.duration !== -1 && entry.duration === 0) {
      warn("zero-duration", "Entry has a zero duration", entry.extinfLine ?? entry.line);
    }
    if (
      entry.extinfLine !== null &&
      entry.title === "" &&
      // HLS segments legitimately carry no title.
      playlist.header.targetDuration === null
    ) {
      warn("missing-title", "Entry has an #EXTINF line but no title", entry.extinfLine);
    }
    if (entry.duration === null) {
      warn(
        "missing-extinf",
        `Entry has no #EXTINF line, duration unknown: ${entry.uri}`,
        entry.line,
      );
    }
    if (
      playlist.header.targetDuration !== null &&
      entry.duration !== null &&
      entry.duration > playlist.header.targetDuration
    ) {
      warn(
        "duration-exceeds-target",
        `Segment duration ${entry.duration}s exceeds #EXT-X-TARGETDURATION ${playlist.header.targetDuration}s`,
        entry.extinfLine ?? entry.line,
      );
    }
    if (opts.checkFiles && !isRemote(entry.uri)) {
      const base = opts.baseDir ?? process.cwd();
      const full = path.resolve(base, entry.uri);
      if (!fs.existsSync(full)) {
        error("missing-file", `Local file does not exist: ${entry.uri}`, entry.line);
      }
    }
  }

  for (const variant of playlist.variants) {
    if (variant.bandwidth === null) {
      warn(
        "variant-no-bandwidth",
        `#EXT-X-STREAM-INF variant has no BANDWIDTH: ${variant.uri}`,
        variant.line,
      );
    }
  }

  if (playlist.isMaster && playlist.entries.length > 0) {
    warn(
      "mixed-playlist",
      "Master playlist declares variants but also contains media entries",
      null,
    );
  }

  if (
    playlist.header.playlistType !== null &&
    playlist.header.playlistType !== "EVENT" &&
    playlist.header.playlistType !== "VOD"
  ) {
    warn(
      "invalid-playlist-type",
      `#EXT-X-PLAYLIST-TYPE must be EVENT or VOD, got: ${playlist.header.playlistType}`,
      null,
    );
  }

  return issues;
}

/** True when the issue list contains no errors (warnings are tolerated). */
export function hasErrors(issues: ParseIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}
