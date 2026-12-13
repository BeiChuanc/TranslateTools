import createQPDF_folio from "./bin/qpdf.mjs";

// 在工作线程中给已有 PDF 添加编辑权限，并通过转移字节把结果送回页面。
self.addEventListener("message", async ({ data: input_folio }) => {
  try {
    const qpdf_folio = await createQPDF_folio({
      noInitialRun: true,
      locateFile: name_folio => new URL("./bin/" + name_folio, import.meta.url).href
    });
    const password_folio = Array.from(crypto.getRandomValues(new Uint8Array(24)),
      byte_folio => byte_folio.toString(16).padStart(2, "0")).join("");
    qpdf_folio.FS.writeFile("/input.pdf", new Uint8Array(input_folio));
    const status_folio = qpdf_folio.callMain([
      "/input.pdf", "--encrypt", "", password_folio, "256",
      "--modify=none", "--print=full", "--extract=y", "--", "/output.pdf"
    ]);
    if (status_folio !== 0) throw new Error("无法设置 PDF 编辑权限。");
    const pdf_folio = qpdf_folio.FS.readFile("/output.pdf").buffer;
    self.postMessage({ pdf: pdf_folio }, [pdf_folio]);
  } catch {
    self.postMessage({ error: "无法按所选编辑权限生成 PDF。" });
  }
}, { once: true });
