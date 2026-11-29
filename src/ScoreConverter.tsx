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
        (format !== "xml" && format !== "musicxml" && format !== "ust" && format !== "ustx")
      ) {
        throw new Error("Hãy chọn tệp .musicxml, .xml, .ust hoặc .ustx.");
      }

      const bytes = await file.arrayBuffer();
      let source: string;
      try {
        source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        if (format !== "ust") throw new Error("Hãy lưu tệp với mã hóa UTF-8.");
        source = new TextDecoder("shift_jis", { fatal: true }).decode(bytes);
      }

      const { content, converted, skipped } = convertScore(source, format);
      const blob = new Blob([format === "ust" ? "\uFEFF" : "", content], {
        type:
          format === "xml" || format === "musicxml"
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
        `Đã thêm âm vị cho ${converted} lời ca.${skipped ? ` Có ${skipped} lời ca không phiên âm được.` : ""}`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể chuyển đổi tệp.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="score-converter-title" className="score-converter">
      <h2 id="score-converter-title">Chuyển đổi lời ca trong bản nhạc</h2>
      <p>
        Thêm âm vị vào lời ca, ví dụ <code>bá [b a]</code>. Tệp được xử lý ngay trong trình duyệt và
        tải xuống theo định dạng gốc.
      </p>
      <label htmlFor="score-file">Tệp MusicXML, UST hoặc USTX</label>
      <input
        id="score-file"
        type="file"
        accept=".musicxml,.xml,.ust,.ustx"
        disabled={busy}
        onChange={(event) => {
          setFile(event.currentTarget.files?.[0]);
          setMessage("");
          setError("");
        }}
      />
      <button type="button" className="bg-blue-600" disabled={!file || busy} onClick={download}>
        {busy ? "Đang chuyển đổi…" : "Chuyển đổi và tải xuống"}
      </button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
