# 文档转换台

在浏览器中打开 Word 文档，预览原文并导出 PDF。界面使用中文，支持 `.doc` 和 `.docx`，每次处理一份文件，大小上限为 100 MB。

## 使用方式

1. 选择或拖入 Word 文件，左侧会显示按页渲染的原文预览。
2. 选择「不加密」或「加密并限制编辑」，然后点击「转换为 PDF」。限制编辑模式无需输入打开密码，仍可复制和打印。编辑限制由支持 PDF 权限的阅读器执行。
3. 确认右侧的 PDF 预览后，点击「保存 PDF」。下载文件沿用原文的名称。

## 本机运行

需要 Go 1.24 或更新版本，以及支持命令行 PDF 导出参数的 LibreOffice（7.4 或更新版本）。如果 LibreOffice 安装在其他位置，可用 `FOLIO_SOFFICE` 指定可执行文件。Linux 请安装 Noto CJK 或其他覆盖中文字符的字体。

```sh
git clone https://github.com/BeiChuanc/TranslateTools.git
cd TranslateTools
go run .
```

在浏览器中打开 <http://127.0.0.1:8765/>。macOS 也可双击 `start_web_folio.command` 启动。

## 部署 Web 服务

网页由 Go 服务提供，Word 排版和转换由同一环境中的 LibreOffice 完成。GitHub Pages 提供静态托管，完整工作台需要能运行容器或 Go 与 LibreOffice 的主机。

使用 Docker 启动包含 LibreOffice 和中文字体的镜像：

```sh
docker build -t translate-tools .
docker run --rm -p 127.0.0.1:8765:8765 translate-tools
```

使用反向代理时，将 `FOLIO_ORIGIN` 设为浏览器访问的完整站点地址（例如 `https://convert.example.com`），并让代理保留请求的 `Host`。建议单实例运行，工作台会话保存在实例内。`GET /healthz` 返回 HTTP 204，可用于健康检查。

仓库中的 `render.yaml` 定义了一个免费的 Render Docker Web 服务。在 Render 的 Blueprint 页面选中此 GitHub 仓库并部署后，可通过平台提供的 HTTPS 地址打开工作台。免费实例可能在闲置后休眠，首次打开需等待服务启动。

## 文件处理

Word 文件、原文预览和导出 PDF 存放在运行转换服务的机器上。移除文件、退出工作台或服务正常停止时会清理对应的临时文件。闲置会话约 30 分钟后自动清理。关闭页面前请先保存所需的 PDF。

## 项目结构

| 文件 | 用途 |
| --- | --- |
| `main_folio.go`、`session_folio.go` | 启动 HTTP 服务，管理网页资源和临时会话 |
| `document_folio.go`、`convert_folio.go`、`fonts_folio.go` | 上传、排版转换、PDF 权限和字体配置 |
| `web/` | 中文界面及 PDF.js 预览资源 |
| `Dockerfile`、`render.yaml` | 容器构建和托管配置 |

项目使用 [Apache 2.0](LICENSE) 许可证。预览引擎和随附字体的许可证位于 `web/lib/` 和 `web/InstrumentSerif-OFL.txt`。
