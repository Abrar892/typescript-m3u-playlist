/** Aggregate statistics over a parsed playlist. */
import { Playlist } from "./types";

export interface PlaylistStats {
  entries: number;
  variants: number;
  /** Sum of all finite, non-negative entry durations, in seconds. */
  totalDurationSeconds: number;
  /** Entries with duration -1 (live / unknown length). */
  liveEntries: number;
  /** Entries with no #EXTINF line at all. */
  unknownDurationEntries: number;
  /** Entry count per group (entries without a group are not counted here). */
  groups: Record<string, number>;
  remoteEntries: number;
  localEntries: number;
  uniqueUris: number;
  duplicateUris: number;
  averageDurationSeconds: number | null;
  longestEntry: { uri: string; title: string; duration: number } | null;
}

const HTTP_RE = /^https?:\/\//i;

export function computeStats(playlist: Playlist): PlaylistStats {
  const groups: Record<string, number> = {};
  const uris = new Set<string>();
  let duplicates = 0;
  let total = 0;
  let timed = 0;
  let live = 0;
  let unknown = 0;
  let remote = 0;
  let local = 0;
  let longest: { uri: string; title: string; duration: number } | null = null;

  for (const entry of playlist.entries) {
    if (uris.has(entry.uri)) duplicates++;
    else uris.add(entry.uri);

    if (entry.group !== null) {
      groups[entry.group] = (groups[entry.group] ?? 0) + 1;
    }

    if (HTTP_RE.test(entry.uri)) remote++;
    else local++;

    if (entry.duration === null) {
      unknown++;
    } else if (entry.duration === -1) {
      live++;
    } else {
      total += entry.duration;
      timed++;
      if (longest === null || entry.duration > longest.duration) {
        longest = {
          uri: entry.uri,
          title: entry.title === "" ? entry.uri.split("/").pop() ?? entry.uri : entry.title,
          duration: entry.duration,
        };
      }
    }
  }

  return {
    entries: playlist.entries.length,
    variants: playlist.variants.length,
    totalDurationSeconds: total,
    liveEntries: live,
    unknownDurationEntries: unknown,
    groups,
    remoteEntries: remote,
    localEntries: local,
    uniqueUris: uris.size,
    duplicateUris: duplicates,
    averageDurationSeconds: timed > 0 ? total / timed : null,
    longestEntry: longest,
  };
}

/** Format seconds as H:MM:SS (or M:SS when under an hour). */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
