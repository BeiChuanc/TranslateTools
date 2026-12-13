// 接收父页面中的 Word 文件，在 LibreOffice 虚拟文件系统中导出 PDF。
(() => {
  const origin_folio = window.location.origin;
  const bundle_folio = new URL("./bin/", window.location.href);
  const output_folio = "/tmp/out/word.pdf";
  let started_folio = false;

  // 从静态站点读取 gzip 文件，将解压后的流作为指定类型的响应返回。
  async function unpack_folio(name_folio, type_folio) {
    const response_folio = await fetch(new URL(name_folio, bundle_folio));
    if (!response_folio.ok || !response_folio.body) throw new Error("转换引擎资源加载失败。");
    const body_folio = response_folio.body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(body_folio, { headers: { "Content-Type": type_folio } });
  }

  // 加载引擎并执行一次 PDF 导出。检测输出已写入并关闭后向父页面返回数据。
  async function convert_folio(message_folio) {
    let completed_folio = false;
    let outputClosed_folio = false;
    let poll_folio;
    const source_folio = "/tmp/in/word." + message_folio.extension;

    // 结束轮询并返回可传输的 PDF 数据，或返回可在界面展示的错误。
    function finish_folio(error_folio, pdf_folio) {
      if (completed_folio) return;
      completed_folio = true;
      clearInterval(poll_folio);
      const result_folio = { type: "folio-result", error: error_folio, pdf: pdf_folio };
      parent.postMessage(result_folio, origin_folio, pdf_folio ? [pdf_folio] : []);
    }

    // 连续检查两次文件状态，避免在导出器仍持有文件句柄时读取。
    function checkOutput_folio() {
      const fs_folio = window.FS;
      if (!fs_folio) return;
      let ready_folio = false;
      try {
        ready_folio = fs_folio.stat(output_folio).size > 0 &&
          !fs_folio.streams.some(stream_folio => stream_folio?.path === output_folio);
      } catch {
        // 转换开始前输出路径尚未创建。
      }
      if (ready_folio && outputClosed_folio) {
        const bytes_folio = fs_folio.readFile(output_folio);
        finish_folio(null, bytes_folio.slice().buffer);
      }
      outputClosed_folio = ready_folio;
    }

    try {
      const [wasm_folio, data_folio] = await Promise.all([
        WebAssembly.compileStreaming(unpack_folio("soffice.wasm.gz", "application/wasm")),
        unpack_folio("soffice.data.gz", "application/octet-stream").then(response_folio => response_folio.arrayBuffer())
      ]);
      const script_folio = new URL("soffice.js", bundle_folio).href;
      window.Module = {
        arguments: ["--headless", "--norestore", "--convert-to", message_folio.filter, "--outdir", "/tmp/out", source_folio],
        locateFile: path_folio => new URL(path_folio, bundle_folio).href,
        getPreloadedPackage: () => data_folio,
        // Emscripten 使用已编译的模块启动当前线程，再把模块交给后续线程。
        instantiateWasm(imports_folio, ready_folio) {
          WebAssembly.instantiate(wasm_folio, imports_folio)
            .then(instance_folio => ready_folio(instance_folio, wasm_folio))
            .catch(() => finish_folio("无法初始化文档转换引擎。"));
        },
        mainScriptUrlOrBlob: new Blob([`importScripts(${JSON.stringify(script_folio)});`], { type: "text/javascript" }),
        print: () => {},
        printErr(line_folio) {
          if (/^Error:/.test(line_folio)) finish_folio("无法转换此 Word 文件，请确认文件完整且无需密码打开。");
        },
        preRun: [() => {
          const fs_folio = window.FS;
          fs_folio.mkdirTree("/tmp/in");
          fs_folio.mkdirTree("/tmp/out");
          fs_folio.writeFile(source_folio, new Uint8Array(message_folio.input));
        }],
        onAbort: () => finish_folio("转换引擎意外停止，请刷新页面后重试。")
      };
      const loader_folio = document.createElement("script");
      loader_folio.src = script_folio;
      loader_folio.onerror = () => finish_folio("无法加载文档转换引擎，请检查网络后重试。");
      document.body.append(loader_folio);
      poll_folio = setInterval(checkOutput_folio, 250);
    } catch {
      finish_folio("无法加载文档转换引擎，请检查网络后重试。");
    }
  }

  window.addEventListener("message", event_folio => {
    if (started_folio || event_folio.source !== parent || event_folio.origin !== origin_folio) return;
    const message_folio = event_folio.data;
    if (message_folio?.type !== "folio-run" || !["doc", "docx"].includes(message_folio.extension) ||
        !(message_folio.input instanceof ArrayBuffer)) return;
    started_folio = true;
    void convert_folio(message_folio);
  });
  parent.postMessage({ type: "folio-ready" }, origin_folio);
})();
