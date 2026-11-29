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
