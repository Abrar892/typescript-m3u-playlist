/** Shared types for the M3U / M3U8 playlist model. */

export type Attributes = Record<string, string>;

/** One media entry: a URI plus the #EXTINF data that described it. */
export interface PlaylistEntry {
  /** Media URI exactly as written in the playlist (file path or URL). */
  uri: string;
  /** Display title from #EXTINF, or the URI basename when no #EXTINF was given. */
  title: string;
  /** Duration in seconds from #EXTINF; -1 means a live/unknown-length stream,
   *  null means the entry had no #EXTINF line at all. */
  duration: number | null;
  /** Key/value attributes from the #EXTINF line (tvg-id, group-title, ...). */
  attributes: Attributes;
  /** Group from the most recent #EXTGRP line, or group-title attribute. */
  group: string | null;
  /** 1-based line number of the URI line. */
  line: number;
  /** 1-based line number of the #EXTINF line, or null. */
  extinfLine: number | null;
}

/** One rendition of an HLS master playlist (#EXT-X-STREAM-INF). */
export interface HlsVariant {
  uri: string;
  bandwidth: number | null;
  resolution: string | null;
  codecs: string | null;
  frameRate: number | null;
  audio: string | null;
  /** 1-based line number of the #EXT-X-STREAM-INF line. */
  line: number;
}

/** One #EXT-X-MEDIA rendition (audio, subtitles, ...). */
export interface HlsMedia {
  type: string;
  groupId: string | null;
  name: string | null;
  uri: string | null;
  isDefault: boolean;
}

/** Data carried by the #EXTM3U header and the HLS playlist tags. */
export interface PlaylistHeader {
  /** True when the file started with a #EXTM3U line. */
  present: boolean;
  /** Attributes on the #EXTM3U line (x-tvg-url, catchup-source, ...). */
  attributes: Attributes;
  version: number | null;
  targetDuration: number | null;
  mediaSequence: number | null;
  playlistType: string | null;
  endList: boolean;
  /** Attributes of the most recent #EXT-X-KEY line, or null. */
  key: Attributes | null;
}

export type IssueSeverity = "error" | "warning";

export interface ParseIssue {
  severity: IssueSeverity;
  code: string;
  message: string;
  /** 1-based line number, or null when the issue is about the whole file. */
  line: number | null;
}

export interface Playlist {
  header: PlaylistHeader;
  entries: PlaylistEntry[];
  variants: HlsVariant[];
  media: HlsMedia[];
  /** True when the playlist declares variants (an HLS master playlist). */
  isMaster: boolean;
  /** Problems found while parsing (orphan #EXTINF lines, bad numbers, ...). */
  issues: ParseIssue[];
}
