#!/usr/bin/env bash
set -euo pipefail

# 组装 Pages 静态站点并校验 LibreOffice 发布包。
root_folio="$(cd "$(dirname "$0")/.." && pwd)"
output_folio="${1:?请提供静态站点输出目录。}"
asset_folio="$(mktemp -d)"
trap 'rm -rf "$asset_folio"' EXIT
mkdir -p "$output_folio/engine/bin"
cp "$root_folio"/web/*.{html,css,mjs,ttf,txt,ico} "$output_folio/"
cp -R "$root_folio/web/lib" "$output_folio/"
cp "$root_folio/pages/engine.html" "$root_folio/pages/engine_folio.js" "$output_folio/engine/"
cp "$root_folio/pages/protect_folio.mjs" "$output_folio/engine/"
touch "$output_folio/.nojekyll"

release_folio=https://github.com/eze-paz/libreoffice-wasm/releases/download/build-6
source_folio=https://raw.githubusercontent.com/eze-paz/libreoffice-wasm/ff4178cc8c5e599ffd05eed4d163bfb493a2bcd7
fonts_folio=https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans

curl_folio() {
    curl --fail --location --silent --show-error --retry 3 "$1" --output "$2"
}

for asset_name_folio in soffice.js.gz soffice.wasm.gz soffice.data.gz soffice.data.js.metadata.gz soffice.lazy; do
    curl_folio "$release_folio/$asset_name_folio" "$asset_folio/$asset_name_folio"
done
(cd "$asset_folio" && sha256sum --check "$root_folio/pages/engine_folio.sha256")
for license_folio in LICENSE licenses/LibreOffice-LICENSE.txt licenses/LibreOffice-NOTICE.txt coop.js; do
    curl_folio "$source_folio/$license_folio" "$output_folio/engine/${license_folio##*/}"
done
curl_folio "$fonts_folio/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf" "$asset_folio/NotoSansCJKsc-Regular.otf"
curl_folio "${fonts_folio%/Sans}/LICENSE" "$output_folio/engine/Noto-CJK-OFL.txt"
printf '%s\n' "$source_folio" 'https://github.com/eze-paz/libreoffice-wasm/tree/ff4178cc8c5e599ffd05eed4d163bfb493a2bcd7' > "$output_folio/engine/SOURCE"

cp "$asset_folio/soffice.wasm.gz" "$output_folio/engine/bin/"
gzip -dc "$asset_folio/soffice.js.gz" > "$output_folio/engine/bin/soffice.js"
python3 "$root_folio/pages/pack_folio.py" "$asset_folio" "$output_folio"

# 权限工具单独加载，只在导出受限 PDF 时使用。
qpdf_folio="$asset_folio/qpdf.tgz"
curl_folio 'https://registry.npmjs.org/@neslinesli93/qpdf-wasm/-/qpdf-wasm-0.3.1.tgz' "$qpdf_folio"
python3 - "$qpdf_folio" <<'PY'
from base64 import b64encode
from hashlib import sha512
from pathlib import Path
import sys

expected_folio = b"pN6wK7JSq66dtmFpncxPAvuOrILm+sdrm1SI8ZKMCl3TSKKHQeCXoes4p8gXNez8dpEhZ0st+qeN4tLbeCm3kw=="
if b64encode(sha512(Path(sys.argv[1]).read_bytes()).digest()) != expected_folio:
    raise SystemExit("PDF 权限工具完整性校验失败。")
PY
tar -xOzf "$qpdf_folio" package/dist/qpdf.js > "$output_folio/engine/bin/qpdf.mjs"
# 发布包包含 CommonJS 入口，为浏览器模块补充同一工厂函数的导出。
printf '\nexport default Module;\n' >> "$output_folio/engine/bin/qpdf.mjs"
tar -xOzf "$qpdf_folio" package/dist/qpdf.wasm > "$output_folio/engine/bin/qpdf.wasm"
tar -xOzf "$qpdf_folio" package/LICENSE > "$output_folio/engine/QPDF-WASM-LICENSE.txt"
curl_folio 'https://raw.githubusercontent.com/qpdf/qpdf/856d32c610334855d30e96d25eb5f9636fb62f08/LICENSE.txt' "$output_folio/engine/QPDF-LICENSE.txt"
