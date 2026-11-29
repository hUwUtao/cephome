import { expect, test } from "bun:test";
import { parse } from "yaml";
import { convertScore } from "./score-converter.ts";

test("MusicXML annotates lyric text and preserves rests, pitches, and existing hints", () => {
  const source = `<score-partwise><part><measure>
		<note><pitch><step>C</step><octave>4</octave></pitch><lyric><syllabic>single</syllabic><text>bá</text></lyric></note>
		<note><rest/><lyric><text>bá</text></lyric></note>
		<note><lyric><text>bá [custom]</text></lyric><lyric><text>xyz</text></lyric></note>
	</measure></part></score-partwise>`;
  const result = convertScore(source, "musicxml");
  expect(result).toEqual({
    content: source.replace("<text>bá</text>", "<text>bá [b a]</text>"),
    converted: 1,
    skipped: 1,
  });
  expect(convertScore(result.content, "musicxml").converted).toBe(0);
});

test("namespaced timewise MusicXML is supported", () => {
  const source =
    '<s:score-timewise xmlns:s="urn:score"><s:measure><s:part><s:note><s:lyric><s:text>bá</s:text></s:lyric></s:note></s:part></s:measure></s:score-timewise>';
  expect(convertScore(source, "xml").content).toBe(source.replace("bá", "bá [b a]"));
});

test("UST keeps rests, timing, and line endings", () => {
  const source = [
    "[#VERSION]",
    "UST Version1.2",
    "Charset=Shift_JIS",
    "[#0000]",
    "Lyric=bá",
    "Length=480",
    "[#0001]",
    "Lyric=R",
    "[#0002]",
    "Lyric=bá [manual]",
    "[#TRACKEND]",
    "",
  ].join("\r\n");
  expect(convertScore(source, "ust").content).toBe(
    source.replace("Charset=Shift_JIS", "Charset=UTF-8").replace("Lyric=bá", "Lyric=bá [b a]"),
  );
});

test("USTX only changes sung lyrics in voice parts", () => {
  const source = `name: bá
voice_parts:
- position: 0
  notes:
  - {position: 0, duration: 480, tone: 60, lyric: bá}
  - {position: 480, duration: 240, tone: 62, lyric: +}
  - {position: 720, duration: 240, tone: 64, lyric: "bá [manual]"}
`;
  const result = convertScore(source, "ustx");
  expect(result.converted).toBe(1);
  expect(parse(result.content)).toEqual(parse(source.replace("lyric: bá}", 'lyric: "bá [b a]"}')));
});

test("rejects incompatible files", () => {
  expect(() => convertScore("<html/>", "xml")).toThrow();
  expect(() => convertScore("Lyric=bá", "ust")).toThrow();
  expect(() => convertScore("voice_parts: [", "ustx")).toThrow();
});

test("MIDI fills only missing lyric tags and preserves timing, running status, and other events", () => {
  const encoder = new TextEncoder();
  const bare = "bá" + " ".repeat(123);
  const tagged = encoder.encode("bá [b a]" + " ".repeat(123));
  const preserved = encoder.encode("bá [custom]");
  const trackStart = [0, 0x90, 60, 90, 30, 62, 85]; // Second note uses running status.
  const trackEnd = [
    60,
    0xff,
    0x05,
    preserved.length,
    ...preserved,
    0,
    0xff,
    0x05,
    1,
    0xff, // Undecodable lyric stays byte-for-byte.
    0,
    0xff,
    0x01,
    1,
    0x61, // Generic text stays byte-for-byte.
    0,
    0xf0,
    2,
    0x7d,
    0xf7,
    0,
    0xff,
    0x2f,
    0,
  ];
  const midiFile = (track: number[]) =>
    Uint8Array.from([
      0x4d,
      0x54,
      0x68,
      0x64,
      0,
      0,
      0,
      6,
      0,
      0,
      0,
      1,
      1,
      0xe0,
      0x4d,
      0x54,
      0x72,
      0x6b,
      0,
      0,
      0,
      track.length,
      ...track,
    ]);
  const source = midiFile([
    ...trackStart,
    10,
    0xff,
    0x05,
    126,
    ...encoder.encode(bare),
    ...trackEnd,
  ]);
  const expected = midiFile([...trackStart, 10, 0xff, 0x05, 0x81, 4, ...tagged, ...trackEnd]);

  const result = convertScore(source, "mid");
  expect(result).toEqual({ content: expected, converted: 1, skipped: 1 });
  expect(convertScore(result.content, "midi")).toEqual({
    content: expected,
    converted: 0,
    skipped: 1,
  });
  expect(() => convertScore(source.subarray(0, -1), "mid")).toThrow();
});

test("MIDI without embedded lyrics is preserved", () => {
  const source = Uint8Array.from([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0,
    0xff, 0x2f, 0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 8, 0, 0x90, 60, 90, 0, 0xff, 0x2f, 0,
  ]);
  expect(convertScore(source, "mid")).toEqual({ content: source, converted: 0, skipped: 0 });
});
