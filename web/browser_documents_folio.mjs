import { editPermissions_folio, openPDF_folio } from "./pdf_documents_folio.mjs";

const engineURL_folio = new URL("./engine/engine.html?v=2", import.meta.url);
const engineBin_folio = new URL("./bin/", engineURL_folio);
const permissionsURL_folio = new URL("./protect_folio.mjs", engineURL_folio);
let engineAssets_folio;

// 从站点读取压缩资源，流式解压并返回带有对应类型的响应。
async function unpack_folio(name_folio, type_folio, signal_folio) {
  const response_folio = await fetch(new URL(name_folio, engineBin_folio), { signal: signal_folio });
  if (!response_folio.ok || !response_folio.body) throw new Error("无法加载文档转换引擎，请检查网络后重试。");
  return new Response(response_folio.body.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "Content-Type": type_folio }
  });
}

// 预载和转换共用下载、解压及编译结果。下载中断后允许重试。
function prepareEngine_folio() {
  if (!engineAssets_folio) {
    const controller_folio = new AbortController();
    const assets_folio = {
      controller: controller_folio,
      ready: Promise.all([
        WebAssembly.compileStreaming(unpack_folio("soffice.wasm.gz", "application/wasm", controller_folio.signal)),
        unpack_folio("soffice.data.gz", "application/octet-stream", controller_folio.signal)
          .then(response_folio => response_folio.arrayBuffer())
      ]).catch(() => {
        controller_folio.abort();
        if (engineAssets_folio === assets_folio) engineAssets_folio = undefined;
        throw new Error("无法加载文档转换引擎，请检查网络后重试。");
      })
    };
    engineAssets_folio = assets_folio;
  }
  return engineAssets_folio;
}

// 在独立的引擎页面处理一份文档。页面关闭后释放该次 LibreOffice 运行的内存。
function renderWord_folio(bytes_folio, extension_folio, filter_folio) {
  const assets_folio = prepareEngine_folio();
  return new Promise((resolve_folio, reject_folio) => {
    const frame_folio = document.createElement("iframe");
    frame_folio.hidden = true;
    frame_folio.title = "文档转换引擎";
    frame_folio.src = engineURL_folio.href;
    const target_folio = engineURL_folio.origin;

    let finished_folio = false;
    // 完成或超时时收回监听器和引擎页面，再结算转换结果。
    function finish_folio(error_folio, result_folio) {
      if (finished_folio) return;
      finished_folio = true;
      clearTimeout(timeout_folio);
      window.removeEventListener("message", receive_folio);
      frame_folio.remove();
      if (error_folio) reject_folio(new Error(error_folio));
      else resolve_folio(result_folio);
    }

    // 仅接收当前引擎实例的消息。编译模块和数据包供后续文档使用。
    function receive_folio(event_folio) {
      if (event_folio.source !== frame_folio.contentWindow || event_folio.origin !== target_folio) return;
      const message_folio = event_folio.data;
      if (message_folio?.type === "folio-ready") {
        assets_folio.ready.then(([wasm_folio, resources_folio]) => {
          if (finished_folio) return;
          frame_folio.contentWindow.postMessage({
            type: "folio-run", input: bytes_folio, extension: extension_folio,
            filter: filter_folio, wasm: wasm_folio, resources: resources_folio
          }, target_folio, [bytes_folio]);
        }).catch(error_folio => finish_folio(error_folio.message));
      } else if (message_folio?.type === "folio-result") {
        finish_folio(message_folio.error, message_folio.pdf);
      }
    }

    const timeout_folio = setTimeout(() => {
      finish_folio("转换超时，请检查网络或用较小的文件重试。");
    }, 240_000);
    window.addEventListener("message", receive_folio);
    assets_folio.ready.catch(error_folio => finish_folio(error_folio.message));
    document.body.append(frame_folio);
  });
}

// 读取权限并把打开的 PDF 交给预览栏，避免重复解析和启动预览线程。
async function checkPDF_folio(bytes_folio, restricted_folio) {
  const task_folio = openPDF_folio(bytes_folio);
  let permissions_folio;
  let pages_folio;
  try {
    const pdf_folio = await task_folio.promise;
    pages_folio = pdf_folio.numPages;
    permissions_folio = await pdf_folio.getPermissions();
  } catch {
    await task_folio.destroy().catch(() => {});
    throw new Error("转换引擎未生成可直接打开的 PDF。");
  }
  if ((!restricted_folio && permissions_folio === null) ||
      (restricted_folio && permissions_folio &&
        editPermissions_folio.every(flag_folio => !permissions_folio.includes(flag_folio)))) {
    return { preview: bytes_folio, task: task_folio, pages: pages_folio };
  }
  await task_folio.destroy().catch(() => {});
  throw new Error("无法按所选编辑权限生成 PDF。");
}

// 在独立线程为排版完成的 PDF 设置权限，成功或失败后释放线程和临时字节。
function protectPDF_folio(bytes_folio) {
  return new Promise((resolve_folio, reject_folio) => {
    const worker_folio = new Worker(permissionsURL_folio, { type: "module" });
    const timeout_folio = setTimeout(() => finish_folio("设置 PDF 编辑权限超时。"), 60_000);

    function finish_folio(error_folio, pdf_folio) {
      clearTimeout(timeout_folio);
      worker_folio.terminate();
      if (error_folio) reject_folio(new Error(error_folio));
      else resolve_folio(pdf_folio);
    }

    worker_folio.onmessage = event_folio => finish_folio(event_folio.data.error, event_folio.data.pdf);
    worker_folio.onerror = () => finish_folio("无法加载 PDF 权限工具，请检查网络后重试。");
    const copy_folio = bytes_folio.slice(0);
    worker_folio.postMessage(copy_folio, [copy_folio]);
  });
}

// 提供浏览器中的预览、转换和下载。会话对象持有源文件与渲染结果的内存副本。
export const browserDocuments_folio = {
  prepare() {
    void prepareEngine_folio().ready.catch(() => {});
  },
  exit() {
    engineAssets_folio?.controller.abort();
    engineAssets_folio = undefined;
  },
  async upload(file_folio) {
    const extension_folio = file_folio.name.toLowerCase().endsWith(".docx") ? "docx" : "doc";
    const bytes_folio = await file_folio.arrayBuffer();
    const preview_folio = await renderWord_folio(bytes_folio, extension_folio, "pdf:writer_pdf_Export");
    const checked_folio = await checkPDF_folio(preview_folio, false);
    return { name: file_folio.name, size: file_folio.size, ...checked_folio };
  },
  async convert(word_folio, restricted_folio) {
    if (!restricted_folio) return { restricted: false, preview: word_folio.preview, pages: word_folio.pages };
    if (word_folio.restrictedPDF) return { restricted: true, preview: word_folio.restrictedPDF, pages: word_folio.pages };
    const pdf_folio = await protectPDF_folio(word_folio.preview);
    const checked_folio = await checkPDF_folio(pdf_folio, true);
    if (checked_folio.pages !== word_folio.pages) {
      await checked_folio.task.destroy().catch(() => {});
      throw new Error("受限 PDF 的页数与原文不一致。");
    }
    word_folio.restrictedPDF = pdf_folio;
    return { restricted: true, ...checked_folio };
  },
  download(word_folio, output_folio) {
    const url_folio = URL.createObjectURL(new Blob([output_folio.preview], { type: "application/pdf" }));
    return { url: url_folio, name: word_folio.name.replace(/\.docx?$/i, ".pdf"), release: () => URL.revokeObjectURL(url_folio) };
  }
};
