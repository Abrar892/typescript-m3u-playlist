/** Shared playlist fixtures for the test suite. */

export const SIMPLE = `#EXTM3U x-tvg-url="https://example.com/epg.xml"
#EXTINF:-1 tvg-id="cnn" tvg-logo="cnn.png" group-title="News",CNN International
http://stream.example.com/cnn.m3u8
#EXTINF:214.5,Artist One - Song One
/music/artist-one/song-one.mp3
#EXTINF:180 group-title="Rock",Rock Anthem
/music/rock/anthem.flac
`;

export const WITH_GROUPS = `#EXTM3U
#EXTGRP:News
#EXTINF:-1,BBC World
http://stream.example.com/bbc
#EXTGRP:Music
#EXTINF:200,Chill Track
/music/chill.mp3
`;

export const HLS_MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1280000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"
low.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2560000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2",AUDIO="audio-en"
mid.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5120000,RESOLUTION=1920x1080,FRAME-RATE=60
high.m3u8
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio-en",NAME="English",DEFAULT=YES,URI="audio-en.m3u8"
`;

export const HLS_MEDIA = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.com/key.bin"
#EXTINF:9.009,
segment0.ts
#EXTINF:10.0,
segment1.ts
#EXT-X-ENDLIST
`;

export const NO_HEADER = `#EXTINF:120,No Header Song
/music/noheader.mp3
`;

export const BROKEN = `#EXTM3U
#EXTINF:100,First
#EXTINF:200,Orphaned By Next Extinf
/music/second.mp3
#EXTINF:abc,Bad Duration
/music/bad.mp3
#EXTINF:50,Duplicate
/music/dup.mp3
#EXTINF:50,Duplicate Again
/music/dup.mp3
#EXTINF:999,Trailing Orphan
`;

export const CRLF_BOM = "\uFEFF#EXTM3U\r\n#EXTINF:120,Title, With Comma\r\nhttp://example.com/a.mp3\r\n";

export const QUOTED_COMMA_TITLE = `#EXTM3U
#EXTINF:300 tvg-id="ch1" group-title="News, World",Evening News, Live
http://example.com/news
`;

export const PLAIN_LIST = `#EXTM3U
/music/a.mp3
/music/b.mp3
`;
