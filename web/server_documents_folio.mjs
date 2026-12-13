// 请求本机工作台并在连接中断、会话失效或操作失败时抛出中文错误。
async function request_folio(path_folio, options_folio) {
  let response_folio;
  try {
    response_folio = await fetch(path_folio, options_folio);
  } catch {
    throw new Error("无法连接工作台，请确认网页服务已启动。");
  }
  if (response_folio.status === 204) return null;
  if (response_folio.status === 410) throw new Error("会话已过期，请刷新页面后重新上传。");
  const data_folio = await response_folio.json().catch(() => ({}));
  if (!response_folio.ok) throw new Error(data_folio.error || "操作失败，请重试。");
  return data_folio;
}

// 提供本机服务的文档会话操作，预览和下载使用当前会话下的相对地址。
export const serverDocuments_folio = {
  async upload(file_folio) {
    const form_folio = new FormData();
    form_folio.append("word", file_folio);
    const word_folio = await request_folio("api/upload", { method: "POST", body: form_folio });
    return { ...word_folio, preview: "api/original" };
  },
  async convert(_word_folio, restricted_folio) {
    const output_folio = await request_folio("api/convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restricted: restricted_folio })
    });
    return { ...output_folio, preview: "api/result" };
  },
  download() { return { url: "api/result?download=1" }; },
  remove() { return request_folio("api/remove", { method: "POST" }); },
  exit() { return request_folio("api/exit", { method: "POST" }); },
  ping() { void fetch("api/ping").catch(() => {}); }
};
