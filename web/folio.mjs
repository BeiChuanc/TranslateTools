import * as pdfjs from "./lib/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("./lib/pdf.worker.min.mjs", import.meta.url).href;
const assetRoot = new URL("./lib/", import.meta.url);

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
  for (const control of [ui.dropzone, ui.replace, ui.remove, ui.protection, ui.exit]) control.disabled = busy;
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

// 调用网页工作台接口，并把可读的错误传递给界面。
async function request(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("无法连接工作台，请确认网页服务已启动。");
  }
  if (response.status === 204) return null;
  if (response.status === 410) throw new Error("会话已过期，请刷新页面后重新上传。");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "操作失败，请重试。");
  return data;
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

// 分批绘制预览 PDF 并返回页数，避免长文档同时占用大量内存。
async function showPreview(view, path) {
  resetPreview(view, "正在加载预览…");
  const task = pdfjs.getDocument({
    url: new URL(path, window.location.href).href,
    cMapUrl: new URL("cmaps/", assetRoot).href, cMapPacked: true,
    standardFontDataUrl: new URL("standard_fonts/", assetRoot).href,
    wasmUrl: new URL("wasm/", assetRoot).href, isEvalSupported: false
  });
  previews.set(view, task);
  const pdf = await task.promise;
  if (previews.get(view) !== task) return 0;

  const stack = document.createElement("div");
  stack.className = "rendered-pages";
  const more = document.createElement("button");
  more.className = "more-pages";
  more.type = "button";
  let next = 1;

  // 追加下一批页面。固定像素上限并让 CSS 适配切换后的预览宽度。
  async function addPages() {
    const end = Math.min(pdf.numPages, next + 5);
    more.disabled = true;
    more.textContent = "正在加载页面…";
    while (next <= end && previews.get(view) === task) {
      const page = await pdf.getPage(next);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 1200 / natural.width, 1600 / natural.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `第 ${next} 页`);
      await page.render({ canvas, viewport }).promise;
      if (previews.get(view) !== task) return;
      stack.insertBefore(canvas, more);
      page.cleanup();
      next++;
    }
    more.hidden = next > pdf.numPages;
    more.disabled = false;
    more.textContent = `继续加载（剩余 ${pdf.numPages - next + 1} 页）`;
  }
  more.addEventListener("click", () => {
    addPages().catch(() => {
      if (previews.get(view) === task) {
        more.textContent = "加载失败，点击重试";
        more.disabled = false;
      }
    });
  });
  stack.append(more);
  view.replaceChildren(stack);
  await addPages();
  return pdf.numPages;
}

// 读取 files 中的一份 Word 文件并在成功后替换当前状态。
async function importWord(files) {
  if (activity || !files.length) return;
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
    const form = new FormData();
    form.append("word", files[0]);
    word = await request("api/upload", { method: "POST", body: form });
    output = null;
    resetPreview(ui.pdf);
    selectView("compare");
    try {
      await showPreview(ui.word, "api/original");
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
    output = await request("api/convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restricted: selected.value === "restricted" })
    });
    if (ui.pdfPane.hidden) selectView("compare");
    try {
      output.pages = await showPreview(ui.pdf, "api/result");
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

ui.dropzone.addEventListener("click", () => ui.file.click());
ui.replace.addEventListener("click", () => ui.file.click());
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
    await request("api/remove", { method: "POST" });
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
  link.href = "api/result?download=1";
  document.body.append(link);
  link.click();
  link.remove();
  ui.status.textContent = "已交给浏览器保存 PDF";
});
ui.exit.addEventListener("click", async () => {
  if (activity) return;
  showError();
  activity = "exit";
  update();
  try {
    await request("api/exit", { method: "POST" });
    clearInterval(heartbeat);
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
heartbeat = setInterval(() => {
  void fetch("api/ping").catch(() => {});
}, 60000);
