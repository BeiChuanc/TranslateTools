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
