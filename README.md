# m3u-playlist — M3U/M3U8 Playlist Parser & Validator CLI

A zero-dependency TypeScript CLI that parses, validates, inspects and converts
M3U and M3U8 playlists — the files behind IPTV channel lists, music libraries
and HLS video streams.

## The problem

Playlists look trivial until you have to trust one. A channel list with a
dangling `#EXTINF`, a duplicated stream URL, a local file that was moved, or a
segment longer than the declared target duration will fail silently in a
player — or fail loudly at 2 a.m. in production. Hand-rolled checks with
`grep` miss the structure: quoted attribute values contain commas, HLS master
playlists nest variants under `#EXT-X-STREAM-INF`, and `#EXTINF:-1` means
"live", not "minus one second".

`m3uplay` understands the format properly and tells you exactly what is wrong,
with line numbers.

## What it does

- **Parse** plain M3U and HLS playlists: `#EXTM3U` header attributes,
  `#EXTINF` (duration, `tvg-id`/`group-title`/custom attributes, titles with
  commas), `#EXTGRP`, and HLS tags (`#EXT-X-STREAM-INF` variants with
  bandwidth/resolution/codecs, `#EXT-X-MEDIA`, `#EXT-X-KEY`,
  `#EXT-X-TARGETDURATION`, `#EXT-X-ENDLIST`).
- **Validate** with precise diagnostics: missing `#EXTM3U`, orphan `#EXTINF`
  lines, duplicate URIs, bad durations, segments that exceed the target
  duration, mixed master/media playlists, and — with `--check-files` — local
  files that do not exist on disk.
- **Stats**: entry/variant counts, total and average duration, live vs.
  unknown-length entries, remote vs. local entries, per-group breakdowns,
  longest entry.
- **Convert** entries to JSON or CSV (RFC 4180 quoting) for piping into other
  tools.
- Reads from a file or stdin, and every command has a `--json` mode for
  scripting and CI.

## Design decisions

1. **The parser never throws on malformed input.** Every problem is a typed
   issue (`error` / `warning` with a stable `code` and line number) collected
   during parsing, so a validator can report all problems in one pass instead
   of dying on the first. The CLI then maps issues to exit codes.
2. **Line-based, quote-aware tokenising — not one big regex.** Attribute
   lists are split on commas outside double quotes, so `group-title="News,
   World"` survives intact and a title containing a comma is not mistaken
   for an attribute boundary.
3. **HLS is a first-class citizen, not an afterthought.** Master playlists
   (variants) and media playlists (segments, keys, target duration) are
   modelled separately, which is what makes checks like
   "segment longer than target duration" and "master playlist with media
   entries" possible at all.
4. **Zero runtime dependencies.** Only Node's standard library, so the tool
   installs anywhere Node 18+ runs and never breaks on a transitive update.

## Installation

Requires Node.js 18 or later.

```bash
npm install
npm run build
```

## Usage

```bash
# List the entries of a playlist
node dist/src/cli.js parse playlist.m3u

# Validate it (exit 2 on errors; --strict also fails on warnings)
node dist/src/cli.js validate playlist.m3u --check-files --strict

# Aggregate statistics
node dist/src/cli.js stats playlist.m3u

# Convert entries to CSV or JSON
node dist/src/cli.js convert playlist.m3u --to csv
node dist/src/cli.js convert playlist.m3u --to json --out playlist.json

# Pipe a playlist in from stdin
cat playlist.m3u | node dist/src/cli.js stats -
```

Example output:

```
$ node dist/src/cli.js stats channels.m3u
Entries:          128
Variants:         0
Total duration:   4:12:30 (15150s)
Average duration: 2:04
Live entries:     96
Unknown duration: 0
Remote entries:   128
Local entries:    0
Unique URIs:      127
Duplicate URIs:   1
Groups:
  News: 12
  Sports: 31
```

Exit codes: `0` ok, `1` usage error, `2` validation failed,
`3` input unreadable.

## Running the tests

```bash
npm test
```

61 tests (`node:test`): parser edge cases (BOM/CRLF, quoted commas, orphan
tags), validation rules, statistics, formatting, and CLI end-to-end runs
including stdin piping and exit codes.

## Tech stack

- TypeScript (strict mode), compiled with `tsc`
- Node.js standard library only — no runtime dependencies
- `node:test` + `node:assert/strict` for tests

## License

MIT
