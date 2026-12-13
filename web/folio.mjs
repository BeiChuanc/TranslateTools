import { openPDF_folio } from "./pdf_documents_folio.mjs";
import { serverDocuments_folio } from "./server_documents_folio.mjs";

const browserMode_folio = document.documentElement.dataset.conversion === "browser";
const documents_folio = browserMode_folio
  ? (await import("./browser_documents_folio.mjs?v=2")).browserDocuments_folio
  : serverDocuments_folio;
const unavailable_folio = browserMode_folio &&
  (typeof WebAssembly.Suspending !== "function" || typeof DecompressionStream !== "function");

const element = (id) => document.getElementById(id);
const ui = {
  workbench: element("workbench"), file: element("file"), dropzone: element("dropzone"),
  selection: element("selection"), name: element("file-name"), size: element("file-size"),
  replace: element("replace"), remove: element("remove"), protection: element("protection"),
  convert: element("convert"), error: element("error"), wordPane: element("word-pane"),
  pdfPane: element("pdf-pane"), word: element("word-preview"), pdf: element("pdf-preview"),
  status: element("status"), save: element("save"), exit: element("exit"), closed: element("closed")
};
const templates = new Map([[ui.word, ui.word.firstElementChild.cloneNode(true)], [ui.pdf, ui.pdf.firstElementChild.cloneNode(true)]]);
const previews = new Map();
let word = null;
let output = null;
let activity = "";
let heartbeat;

// 设置交互控件和状态提示，使处理中、就绪和失败均可直接识别。
function update() {
  const busy = Boolean(activity);
  ui.dropzone.hidden = Boolean(word);
  ui.selection.hidden = !word;
  if (word) {
    ui.name.textContent = word.name;
    ui.name.title = word.name;
    ui.size.textContent = word.size < 1048576 ? `${Math.max(1, Math.round(word.size / 1024))} KB` : `${(word.size / 1048576).toFixed(1)} MB`;
  }
  for (const control of [ui.dropzone, ui.replace, ui.remove, ui.protection, ui.exit]) control.disabled = busy || unavailable_folio;
  ui.dropzone.querySelector("strong").textContent = activity === "upload" ? "正在生成原文预览…" : "选择 Word 文件";
  ui.convert.disabled = busy || !word || Boolean(output);
  ui.convert.firstElementChild.textContent = activity === "convert" ? "正在转换…" : output ? "转换完成" : "转换为 PDF";
  ui.convert.lastElementChild.textContent = output ? "✓" : "→";
  ui.save.disabled = busy || !(output?.pages || output?.canDownload);
  if (!output) ui.status.textContent = activity === "convert" ? "正在生成 PDF…" : "尚未生成 PDF";
  else if (!output.pages) ui.status.textContent = "正在加载 PDF 预览…";
  else ui.status.textContent = `${output.pages} 页 · ${output.restricted ? "已限制编辑" : "未加密"}`;
}

// 使用 text 显示错误。空文本会关闭当前提醒。
function showError(text = "") {
  ui.error.hidden = !text;
  ui.error.textContent = text;
}

// 清理 view 中正在读取的 PDF，并切换为稳定的空白状态或具体提示。
function resetPreview(view, text = "") {
  const previous = previews.get(view);
  if (previous) void previous.destroy().catch(() => {});
  previews.delete(view);
  const template = templates.get(view).cloneNode(true);
  if (text) {
    template.querySelector("strong").textContent = text;
    template.querySelector(":scope > span").remove();
  }
  view.replaceChildren(template);
  view.scrollTop = 0;
}

// 显示首页后立即返回总页数，其余页面在后台分批绘制。
async function showPreview(view, source, openedTask) {
  resetPreview(view, "正在加载预览…");
  const task = openedTask ?? openPDF_folio(source);
  let rendering;
  const preview = {
    destroy() {
      rendering?.cancel();
      return task.destroy();
    }
  };
  previews.set(view, preview);
  const isCurrent = () => previews.get(view) === preview;
  const pdf = await task.promise;
  if (!isCurrent()) return 0;

  const stack = document.createElement("div");
  stack.className = "rendered-pages";
  const more = document.createElement("button");
  more.className = "more-pages";
  more.type = "button";
  let next = 1;

  // 追加下一批页面。固定像素上限并让 CSS 适配切换后的预览宽度。
  async function addPages(count) {
    const end = Math.min(pdf.numPages, next + count - 1);
    more.disabled = true;
    more.textContent = "正在加载页面…";
    while (next <= end && isCurrent()) {
      const page = await pdf.getPage(next);
      if (!isCurrent()) return;
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 1200 / natural.width, 1600 / natural.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `第 ${next} 页`);
      rendering = page.render({ canvas, viewport });
      await rendering.promise;
      rendering = undefined;
      if (!isCurrent()) return;
      stack.insertBefore(canvas, more);
      page.cleanup();
      next++;
    }
    more.hidden = next > pdf.numPages;
    more.disabled = false;
    more.textContent = `继续加载（剩余 ${pdf.numPages - next + 1} 页）`;
  }
  // 后续页面失败时保留已显示的页面，并允许从失败页继续加载。
  function loadMore(count) {
    if (!isCurrent()) return;
    addPages(count).catch(() => {
      if (isCurrent()) {
        more.textContent = "加载失败，点击重试";
        more.disabled = false;
      }
    });
  }
  more.addEventListener("click", () => loadMore(6));
  stack.append(more);
  view.replaceChildren(stack);
  await addPages(1);
  if (next <= pdf.numPages && isCurrent()) {
    more.disabled = true;
    setTimeout(() => loadMore(5), 0);
  }
  return pdf.numPages;
}

// 读取 files 中的一份 Word 文件并在成功后替换当前状态。
async function importWord(files) {
  if (activity || unavailable_folio || !files.length) return;
  showError();
  if (files.length !== 1 || !/\.docx?$/i.test(files[0].name)) {
    showError("请选择一个 .doc 或 .docx 文件。");
    return;
  }
  if (files[0].size > 100 * 1024 * 1024) {
    showError("请选择不超过 100 MB 的文件。");
    return;
  }
  activity = "upload";
  update();
  try {
    const { task, ...loaded } = await documents_folio.upload(files[0]);
    word = loaded;
    output = null;
    resetPreview(ui.pdf);
    selectView("compare");
    try {
      await showPreview(ui.word, word.preview, task);
    } catch {
      resetPreview(ui.word, "无法加载原文预览");
      showError("原文预览加载失败，仍可尝试转换。");
    }
  } catch (error) {
    showError(error.message);
  } finally {
    activity = "";
    update();
  }
}

// 根据所选权限转换，成功后显示实际 PDF，预览失败时仍保留已生成的文件。
async function convertWord() {
  if (activity || !word || output) return;
  showError();
  activity = "convert";
  resetPreview(ui.pdf, "正在转换文档…");
  update();
  const selected = ui.protection.querySelector("input:checked");
  try {
    const { task, ...converted } = await documents_folio.convert(word, selected.value === "restricted");
    output = converted;
    if (ui.pdfPane.hidden) selectView("compare");
    try {
      output.pages = await showPreview(ui.pdf, output.preview, task);
    } catch {
      resetPreview(ui.pdf, "无法加载 PDF 预览");
      output.canDownload = true;
      showError("PDF 已转换，可以保存文件。");
    }
  } catch (error) {
    resetPreview(ui.pdf);
    showError(error.message);
  } finally {
    activity = "";
    update();
    if (output?.canDownload) {
      ui.save.disabled = false;
      ui.status.textContent = output.restricted ? "已限制编辑" : "未加密";
    }
  }
}

// 切换 view 对应的文档栏并更新辅助功能的选中信息。
function selectView(view) {
  for (const option of document.querySelectorAll("[data-view]")) {
    option.setAttribute("aria-pressed", String(option.dataset.view === view));
  }
  ui.wordPane.hidden = view === "pdf";
  ui.pdfPane.hidden = view === "word";
}

// 文件选择器打开期间预载引擎，拖放文件时由转换入口触发。
function chooseFile() {
  documents_folio.prepare?.();
  ui.file.click();
}
ui.dropzone.addEventListener("click", chooseFile);
ui.replace.addEventListener("click", chooseFile);
ui.file.addEventListener("change", () => {
  const files = [...ui.file.files];
  void importWord(files).finally(() => { ui.file.value = ""; });
});
const dropTarget = document.querySelector(".setup");
dropTarget.addEventListener("dragover", (event) => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  if (!activity) dropTarget.classList.add("dragging");
});
dropTarget.addEventListener("dragleave", (event) => {
  if (!dropTarget.contains(event.relatedTarget)) dropTarget.classList.remove("dragging");
});
document.addEventListener("dragover", (event) => {
  if (event.dataTransfer.types.includes("Files")) event.preventDefault();
});
document.addEventListener("drop", (event) => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  dropTarget.classList.remove("dragging");
  if (dropTarget.contains(event.target)) void importWord([...event.dataTransfer.files]);
});

ui.convert.addEventListener("click", convertWord);
ui.protection.addEventListener("change", () => {
  output = null;
  showError();
  resetPreview(ui.pdf);
  update();
});
ui.remove.addEventListener("click", async () => {
  if (activity) return;
  showError();
  activity = "remove";
  update();
  try {
    await documents_folio.remove?.();
    word = null;
    output = null;
    resetPreview(ui.word);
    resetPreview(ui.pdf);
    selectView("compare");
  } catch (error) {
    showError(error.message);
  } finally {
    activity = "";
    update();
  }
});
for (const option of document.querySelectorAll("[data-view]")) {
  option.addEventListener("click", () => selectView(option.dataset.view));
}
ui.save.addEventListener("click", () => {
  if (!output) return;
  const link = document.createElement("a");
  const download = documents_folio.download(word, output);
  link.href = download.url;
  if (download.name) link.download = download.name;
  document.body.append(link);
  link.click();
  link.remove();
  if (download.release) setTimeout(download.release, 30_000);
  ui.status.textContent = "已交给浏览器保存 PDF";
});
ui.exit.addEventListener("click", async () => {
  if (activity) return;
  showError();
  activity = "exit";
  update();
  try {
    await documents_folio.exit?.();
    clearInterval(heartbeat);
    word = null;
    output = null;
    resetPreview(ui.word);
    resetPreview(ui.pdf);
    ui.workbench.hidden = true;
    ui.exit.hidden = true;
    ui.closed.hidden = false;
  } catch (error) {
    showError(error.message);
  } finally {
    activity = "";
    update();
  }
});
if (documents_folio.ping) heartbeat = setInterval(documents_folio.ping, 60_000);
if (unavailable_folio) {
  showError("当前浏览器不支持文档转换，请更新浏览器或使用新版 Chrome、Edge。");
}
update();
