import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import { transcribeSyllable } from "../engine/vmora/index.ts";
import { rewriteMidiLyrics } from "./midi-lyrics.ts";

export type ScoreFormat = "musicxml" | "xml" | "ust" | "ustx" | "mid" | "midi";

type ConversionResult<T> = { content: T; converted: number; skipped: number };

export function convertScore(
  source: string,
  format: Exclude<ScoreFormat, "mid" | "midi">,
): ConversionResult<string>;
export function convertScore(
  source: Uint8Array,
  format: "mid" | "midi",
): ConversionResult<Uint8Array<ArrayBuffer>>;
export function convertScore(source: string | Uint8Array, format: ScoreFormat) {
  let converted = 0;
  let skipped = 0;

  function annotate(lyric: string) {
    const syllable = lyric.trim().normalize("NFC");
    if (!syllable || /\[[^\]]*\]\s*$/.test(syllable) || syllable.startsWith("+")) {
      return lyric;
    }

    const phonemes = /^[\p{Script=Latin}]+$/u.test(syllable)
      ? transcribeSyllable(syllable.toLowerCase())
      : "";
    if (!phonemes) {
      skipped++;
      return lyric;
    }

    converted++;
    const text = lyric.trimEnd();
    return `${text} [${phonemes.replaceAll(",", " ")}]${lyric.slice(text.length)}`;
  }

  if (format === "mid" || format === "midi") {
    if (typeof source === "string") throw new Error("Tệp MIDI phải ở dạng nhị phân.");
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const encoder = new TextEncoder();
    const content = rewriteMidiLyrics(source, (bytes) => {
      let lyric: string;
      try {
        lyric = decoder.decode(bytes);
      } catch {
        skipped++;
        return;
      }
      const updated = annotate(lyric);
      if (updated !== lyric) return encoder.encode(updated);
    });
    return { content, converted, skipped };
  }

  if (typeof source !== "string") throw new Error("Tệp phải ở dạng văn bản.");
  let content: string;
  switch (format) {
    case "musicxml":
    case "xml":
      content = annotateMusicXml(source, annotate);
      break;
    case "ust":
      content = annotateUst(source, annotate);
      break;
    case "ustx":
      content = annotateUstx(source, annotate);
      break;
  }

  return { content, converted, skipped };
}

function annotateMusicXml(source: string, annotate: (lyric: string) => string) {
  const document = new DOMParser({
    onError(level) {
      if (level !== "warning") throw new Error("Tệp MusicXML không hợp lệ.");
    },
  }).parseFromString(source, "application/xml");
  const root = document.documentElement;
  if (root?.localName !== "score-partwise" && root?.localName !== "score-timewise") {
    throw new Error("Tệp phải chứa bản nhạc MusicXML partwise hoặc timewise.");
  }

  const lyrics = root.getElementsByTagNameNS("*", "lyric");
  for (const lyric of Array.from(lyrics)) {
    const note = lyric.parentNode;
    if (lyric.namespaceURI !== root.namespaceURI || note?.localName !== "note") continue;
    const children = Array.from(note.childNodes);
    if (children.some((child) => child.localName === "rest")) continue;

    // Each text fragment may contain a distinct syllable, separated by an elision.
    for (const text of Array.from(lyric.childNodes)) {
      if (text.localName === "text" && text.textContent) {
        const updated = annotate(text.textContent);
        if (updated !== text.textContent) text.textContent = updated;
      }
    }
  }

  const output = new XMLSerializer().serializeToString(document);
  return output.replace(/^(<\?xml\s[^?]*?\bencoding\s*=\s*)(["'])[^"']*\2/i, '$1"UTF-8"');
}

function annotateUst(source: string, annotate: (lyric: string) => string) {
  if (!/^\[#(?:VERSION|SETTING|\d+)\][ \t]*\r?$/m.test(source)) {
    throw new Error("Tệp UST không hợp lệ.");
  }

  let section = "";
  return source.replace(/[^\r\n]+/g, (line) => {
    const header = /^\[#([^\]]+)\][ \t]*$/.exec(line);
    if (header) section = header[1] ?? "";

    if (/^Charset=/i.test(line) && (section === "VERSION" || section === "SETTING")) {
      return "Charset=UTF-8";
    }
    if (!/^\d+$/.test(section) || !line.startsWith("Lyric=")) return line;
    const lyric = line.slice("Lyric=".length);
    return /^r$/i.test(lyric.trim()) ? line : `Lyric=${annotate(lyric)}`;
  });
}

function annotateUstx(source: string, annotate: (lyric: string) => string) {
  const document = parseDocument(source);
  const voiceParts = document.get("voice_parts", true);
  if (document.errors.length > 0 || !isSeq(voiceParts)) {
    throw new Error("Tệp USTX không hợp lệ hoặc thiếu voice_parts.");
  }

  for (const part of voiceParts.items) {
    if (!isMap(part)) continue;
    const notes = part.get("notes", true);
    if (!isSeq(notes)) continue;
    for (const note of notes.items) {
      if (!isMap(note)) continue;
      const lyric = note.get("lyric", true);
      if (isScalar(lyric) && typeof lyric.value === "string") {
        lyric.value = annotate(lyric.value);
      }
    }
  }

  return document.toString({ lineWidth: 0 });
}
