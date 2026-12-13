const engineURL_folio = new URL("./engine/engine.html", import.meta.url);
const editFlags_folio = (1 << 3) | (1 << 5) | (1 << 8) | (1 << 10);

// 在独立的引擎页面处理一份文档，返回 PDF 字节。关闭引擎页面即可释放工作内存。
function renderWord_folio(bytes_folio, extension_folio, filter_folio) {
  return new Promise((resolve_folio, reject_folio) => {
    const frame_folio = document.createElement("iframe");
    frame_folio.hidden = true;
    frame_folio.title = "文档转换引擎";
    frame_folio.src = engineURL_folio.href;
    const target_folio = engineURL_folio.origin;

    // 完成或超时时收回监听器和引擎页面，再结算转换结果。
    function finish_folio(error_folio, result_folio) {
      clearTimeout(timeout_folio);
      window.removeEventListener("message", receive_folio);
      frame_folio.remove();
      if (error_folio) reject_folio(new Error(error_folio));
      else resolve_folio(result_folio);
    }

    // 仅接收当前引擎实例的消息，保留原始 Word 字节以便重新转换。
    function receive_folio(event_folio) {
      if (event_folio.source !== frame_folio.contentWindow || event_folio.origin !== target_folio) return;
      const message_folio = event_folio.data;
      if (message_folio?.type === "folio-ready") {
        const input_folio = bytes_folio.slice(0);
        frame_folio.contentWindow.postMessage({
          type: "folio-run", input: input_folio, extension: extension_folio, filter: filter_folio
        }, target_folio, [input_folio]);
      } else if (message_folio?.type === "folio-result") {
        finish_folio(message_folio.error, message_folio.pdf);
      }
    }

    const timeout_folio = setTimeout(() => finish_folio("转换超时，请检查网络或用较小的文件重试。"), 240_000);
    window.addEventListener("message", receive_folio);
    document.body.append(frame_folio);
  });
}

// 读取转换引擎生成的 PDF 文件尾和加密对象，校验编辑权限与所选模式一致。
function checkPDF_folio(bytes_folio, restricted_folio) {
  const text_folio = new TextDecoder("latin1").decode(bytes_folio);
  const trailer_folio = text_folio.lastIndexOf("trailer");
  if (!text_folio.startsWith("%PDF-") || trailer_folio < 0) throw new Error("转换引擎未生成可读的 PDF。");
  const ref_folio = /\/Encrypt\s+(\d+)\s+(\d+)\s+R\b/.exec(text_folio.slice(trailer_folio));
  if (!restricted_folio && !ref_folio) return;
  if (restricted_folio && ref_folio) {
    const object_folio = new RegExp(`(?:^|[\\r\\n])${ref_folio[1]}\\s+${ref_folio[2]}\\s+obj\\b([\\s\\S]*?)\\bendobj\\b`);
    const data_folio = object_folio.exec(text_folio)?.[1];
    const flags_folio = /\/P\s+(-?\d+)\b/.exec(data_folio)?.[1];
    if (flags_folio && (Number(flags_folio) & editFlags_folio) === 0) return;
  }
  throw new Error("无法按所选编辑权限生成 PDF。");
}

// 提供浏览器中的预览、转换和下载。会话对象持有源文件与渲染结果的内存副本。
export const browserDocuments_folio = {
  async upload(file_folio) {
    const extension_folio = file_folio.name.toLowerCase().endsWith(".docx") ? "docx" : "doc";
    const bytes_folio = await file_folio.arrayBuffer();
    const preview_folio = await renderWord_folio(bytes_folio, extension_folio, "pdf:writer_pdf_Export");
    checkPDF_folio(preview_folio, false);
    return { name: file_folio.name, size: file_folio.size, extension: extension_folio, bytes: bytes_folio, preview: preview_folio };
  },
  async convert(word_folio, restricted_folio) {
    if (!restricted_folio) return { restricted: false, preview: word_folio.preview };
    if (!word_folio.restrictedPDF) {
      const options_folio = {
        RestrictPermissions: { type: "boolean", value: "true" },
        PermissionPassword: { type: "string", value: Array.from(crypto.getRandomValues(new Uint8Array(16)), value_folio => value_folio.toString(16).padStart(2, "0")).join("") },
        Changes: { type: "long", value: "0" },
        Printing: { type: "long", value: "2" },
        EnableCopyingOfContent: { type: "boolean", value: "true" }
      };
      const pdf_folio = await renderWord_folio(word_folio.bytes, word_folio.extension, "pdf:writer_pdf_Export:" + JSON.stringify(options_folio));
      checkPDF_folio(pdf_folio, true);
      word_folio.restrictedPDF = pdf_folio;
    }
    return { restricted: true, preview: word_folio.restrictedPDF };
  },
  download(word_folio, output_folio) {
    const url_folio = URL.createObjectURL(new Blob([output_folio.preview], { type: "application/pdf" }));
    return { url: url_folio, name: word_folio.name.replace(/\.docx?$/i, ".pdf"), release: () => URL.revokeObjectURL(url_folio) };
  }
};
