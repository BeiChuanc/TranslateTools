package web

import "embed"

// Assets_folio 向本地服务提供网页、字体和 PDF 预览资源。
//
//go:embed *.html *.css *.mjs *.ttf *.txt *.ico lib
var Assets_folio embed.FS
