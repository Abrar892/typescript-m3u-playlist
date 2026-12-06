/** Text, JSON and CSV rendering of playlists, stats and issues. */
import { ParseIssue, Playlist } from "./types";
import { PlaylistStats, formatDuration } from "./stats";
import { basenameOf } from "./parser";

/** Quote a CSV field only when it needs quoting (RFC 4180). */
export function csvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

export function entriesToCsv(playlist: Playlist): string {
  const header = "uri,title,duration_seconds,group";
  const rows = playlist.entries.map((e) =>
    [
      csvField(e.uri),
      csvField(e.title),
      e.duration === null ? "" : String(e.duration),
      csvField(e.group ?? ""),
    ].join(","),
  );
  return [header, ...rows].join("\n") + "\n";
}

export function playlistToJson(playlist: Playlist): string {
  return JSON.stringify(
    {
      header: playlist.header,
      isMaster: playlist.isMaster,
      entries: playlist.entries,
      variants: playlist.variants,
      media: playlist.media,
      issues: playlist.issues,
    },
    null,
    2,
  ) + "\n";
}

export function formatEntriesText(playlist: Playlist): string {
  const out: string[] = [];
  out.push(`Playlist: ${playlist.entries.length} entries, ${playlist.variants.length} variants`);
  if (playlist.header.present && Object.keys(playlist.header.attributes).length > 0) {
    out.push(`Header: ${JSON.stringify(playlist.header.attributes)}`);
  }
  for (const entry of playlist.entries) {
    const dur =
      entry.duration === null
        ? "?:??"
        : entry.duration === -1
          ? "LIVE"
          : formatDuration(entry.duration);
    const group = entry.group ? ` [${entry.group}]` : "";
    const title = entry.title === "" ? basenameOf(entry.uri) : entry.title;
    out.push(`  ${dur}  ${title}${group}`);
    out.push(`       ${entry.uri}`);
  }
  for (const variant of playlist.variants) {
    const bw = variant.bandwidth !== null ? `${variant.bandwidth} bps` : "unknown bandwidth";
    const res = variant.resolution ? ` ${variant.resolution}` : "";
    out.push(`  VARIANT  ${bw}${res}`);
    out.push(`       ${variant.uri}`);
  }
  return out.join("\n") + "\n";
}

export function formatStatsText(stats: PlaylistStats): string {
  const out: string[] = [];
  out.push(`Entries:          ${stats.entries}`);
  out.push(`Variants:         ${stats.variants}`);
  out.push(`Total duration:   ${formatDuration(stats.totalDurationSeconds)} (${stats.totalDurationSeconds}s)`);
  out.push(
    `Average duration: ${
      stats.averageDurationSeconds === null
        ? "n/a"
        : formatDuration(stats.averageDurationSeconds)
    }`,
  );
  out.push(`Live entries:     ${stats.liveEntries}`);
  out.push(`Unknown duration: ${stats.unknownDurationEntries}`);
  out.push(`Remote entries:   ${stats.remoteEntries}`);
  out.push(`Local entries:    ${stats.localEntries}`);
  out.push(`Unique URIs:      ${stats.uniqueUris}`);
  out.push(`Duplicate URIs:   ${stats.duplicateUris}`);
  if (stats.longestEntry) {
    out.push(
      `Longest entry:    ${stats.longestEntry.title} (${formatDuration(stats.longestEntry.duration)})`,
    );
  }
  const groupNames = Object.keys(stats.groups).sort();
  if (groupNames.length > 0) {
    out.push("Groups:");
    for (const name of groupNames) {
      out.push(`  ${name}: ${stats.groups[name]}`);
    }
  }
  return out.join("\n") + "\n";
}

export function formatIssuesText(issues: ParseIssue[]): string {
  if (issues.length === 0) return "No issues found.\n";
  const lines = issues.map((i) => {
    const loc = i.line !== null ? `line ${i.line}: ` : "";
    return `${i.severity.toUpperCase()} ${loc}[${i.code}] ${i.message}`;
  });
  return lines.join("\n") + "\n";
}
