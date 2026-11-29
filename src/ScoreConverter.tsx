import { useState } from "react";
import { convertScore } from "./score-converter.ts";

export function ScoreConverter() {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function download() {
    if (!file) return;
    setBusy(true);
    setMessage("");
    setError("");

    try {
      const dot = file.name.lastIndexOf(".");
      const format = file.name.slice(dot + 1).toLowerCase();
      if (
        dot < 0 ||
        (format !== "xml" &&
          format !== "musicxml" &&
          format !== "ust" &&
          format !== "ustx" &&
          format !== "mid" &&
          format !== "midi")
      ) {
        throw new Error("Hãy chọn tệp .musicxml, .xml, .ust, .ustx, .mid hoặc .midi.");
      }

      const bytes = await file.arrayBuffer();
      const isMidi = format === "mid" || format === "midi";
      const { content, converted, skipped } = isMidi
        ? convertScore(new Uint8Array(bytes), format)
        : convertScore(decodeScoreText(bytes, format), format);
      const blob = new Blob([format === "ust" ? "\uFEFF" : "", content], {
        type: isMidi
          ? "audio/midi"
          : format === "xml" || format === "musicxml"
            ? "application/xml"
            : "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${file.name.slice(0, dot)}-phonemes.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        `Đã điền thẻ âm vị cho ${converted} lời ca.${skipped ? ` Có ${skipped} lời ca không phiên âm được.` : ""}`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể chuyển đổi tệp.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="score-converter-title" className="score-converter">
      <h2 id="score-converter-title">Điền thẻ âm vị còn thiếu</h2>
      <p>
        Chỉ điền cho lời ca chưa có thẻ. Ví dụ, <code>bá</code> thành <code>bá [b a]</code>. Các thẻ
        đã có được giữ nguyên.
      </p>
      <p>Tệp MIDI cần có lời ca được nhúng sẵn theo mã hóa UTF-8.</p>
      <label htmlFor="score-file">Tệp MusicXML, UST, USTX hoặc MIDI</label>
      <input
        id="score-file"
        type="file"
        accept=".musicxml,.xml,.ust,.ustx,.mid,.midi"
        disabled={busy}
        onChange={(event) => {
          setFile(event.currentTarget.files?.[0]);
          setMessage("");
          setError("");
        }}
      />
      <button type="button" className="bg-blue-600" disabled={!file || busy} onClick={download}>
        {busy ? "Đang điền thẻ…" : "Điền thẻ và tải xuống"}
      </button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function decodeScoreText(bytes: ArrayBuffer, format: string) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    if (format !== "ust") throw new Error("Hãy lưu tệp với mã hóa UTF-8.");
    return new TextDecoder("shift_jis", { fatal: true }).decode(bytes);
  }
}
