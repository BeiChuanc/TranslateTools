#!/bin/bash
set -euo pipefail

# 在项目目录启动网页，提供 Go 时根据当前源代码构建。
cd "$(dirname "$0")"
binary_folio="$PWD/.folio/folio-web"
go_folio="${FOLIO_GO:-$(command -v go || true)}"
if [[ -n "$go_folio" ]]; then
    mkdir -p .folio
    "$go_folio" build -trimpath -o "$binary_folio" ./server
fi

if [[ ! -x "$binary_folio" ]]; then
    printf '请安装 Go 1.24 或更高版本，再重新运行。\n' >&2
    exit 1
fi

exec "$binary_folio" "$@"
