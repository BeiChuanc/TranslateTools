import * as pdfjs_folio from "./lib/pdf.min.mjs";

pdfjs_folio.GlobalWorkerOptions.workerSrc = new URL("./lib/pdf.worker.min.mjs", import.meta.url).href;
const assetRoot_folio = new URL("./lib/", import.meta.url);

// 打开 PDF 路径或字节数据，调用方销毁返回的加载任务以释放资源。
export function openPDF_folio(source_folio) {
  const input_folio = typeof source_folio === "string"
    ? { url: new URL(source_folio, window.location.href).href }
    : { data: new Uint8Array(source_folio.slice(0)) };
  return pdfjs_folio.getDocument({
    ...input_folio,
    cMapUrl: new URL("cmaps/", assetRoot_folio).href,
    cMapPacked: true,
    standardFontDataUrl: new URL("standard_fonts/", assetRoot_folio).href,
    wasmUrl: new URL("wasm/", assetRoot_folio).href,
    isEvalSupported: false
  });
}

export const editPermissions_folio = [
  pdfjs_folio.PermissionFlag.MODIFY_CONTENTS,
  pdfjs_folio.PermissionFlag.MODIFY_ANNOTATIONS,
  pdfjs_folio.PermissionFlag.FILL_INTERACTIVE_FORMS,
  pdfjs_folio.PermissionFlag.ASSEMBLE
];
