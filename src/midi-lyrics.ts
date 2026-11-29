import { MidiReader } from "../engine/vsinsy/midi/index.ts";

export function rewriteMidiLyrics(
  data: Uint8Array,
  annotate: (lyric: Uint8Array) => Uint8Array | undefined,
) {
  const reader = new MidiReader(data);
  reader.expectAscii("MThd");
  const headerLength = reader.readUint32();
  if (headerLength < 6) throw new Error("Tệp MIDI không hợp lệ.");
  const format = reader.readUint16();
  const tracks = reader.readUint16();
  if (format > 2 || tracks === 0 || (format === 0 && tracks !== 1)) {
    throw new Error("Tệp MIDI không hợp lệ.");
  }
  reader.skip(headerLength - 4);

  const chunks = [data.subarray(0, reader.offset)];
  let tracksRead = 0;
  while (!reader.done) {
    const start = reader.offset;
    const type = String.fromCharCode(...data.subarray(start, start + 4));
    reader.skip(4);
    const length = reader.readUint32();
    const payload = reader.offset;
    if (length < 0) throw new Error("Kích thước khối MIDI không hợp lệ.");
    reader.skip(length);
    if (type !== "MTrk") {
      chunks.push(data.subarray(start, reader.offset));
      continue;
    }

    tracksRead++;
    const track = rewriteTrack(data.subarray(payload, reader.offset), annotate);
    const header = Uint8Array.from(data.subarray(start, payload));
    new DataView(header.buffer).setUint32(4, track.length);
    chunks.push(header, track);
  }

  if (tracksRead !== tracks) throw new Error("Số rãnh MIDI không khớp với phần đầu tệp.");
  return joinBytes(chunks);
}

function rewriteTrack(data: Uint8Array, annotate: (lyric: Uint8Array) => Uint8Array | undefined) {
  const reader = new MidiReader(data);
  const chunks: Uint8Array[] = [];
  let copied = 0;
  let runningStatus = 0;

  while (!reader.done) {
    reader.readVariableLengthQuantity(); // Delta time
    const status = reader.readUint8();
    if (status === 0xff) {
      runningStatus = 0;
      const type = reader.readUint8();
      const lengthStart = reader.offset;
      const length = reader.readVariableLengthQuantity();
      const payload = reader.offset;
      reader.skip(length);
      if (type === 0x2f) break; // End of track
      if (type !== 0x05) continue; // Lyric meta-event

      const updated = annotate(data.subarray(payload, reader.offset));
      if (updated) {
        chunks.push(data.subarray(copied, lengthStart), encodeLength(updated.length), updated);
        copied = reader.offset;
      }
    } else if (status === 0xf0 || status === 0xf7) {
      runningStatus = 0;
      reader.skip(reader.readVariableLengthQuantity());
    } else {
      if (status >= 0xf0 || (status < 0x80 && !runningStatus)) {
        throw new Error("Sự kiện MIDI không hợp lệ.");
      }
      if (status >= 0x80) runningStatus = status;
      else reader.offset--;
      const kind = runningStatus & 0xf0;
      const count = kind === 0xc0 || kind === 0xd0 ? 1 : 2;
      for (let index = 0; index < count; index++) {
        if (reader.readUint8() >= 0x80) throw new Error("Dữ liệu sự kiện MIDI không hợp lệ.");
      }
    }
  }

  if (!copied) return data;
  chunks.push(data.subarray(copied));
  return joinBytes(chunks);
}

function encodeLength(length: number) {
  const bytes = [length & 0x7f];
  for (length >>>= 7; length > 0; length >>>= 7) bytes.unshift((length & 0x7f) | 0x80);
  return Uint8Array.from(bytes);
}

function joinBytes(chunks: Uint8Array[]) {
  const result = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
