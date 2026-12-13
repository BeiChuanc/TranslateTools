import gzip
import json
import shutil
import struct
import sys
import zlib
from pathlib import Path


def pack_folio(source_folio: Path, output_folio: Path) -> None:
    """合并转换引擎文件数据、延迟加载资源和简体中文字体。"""
    bin_folio = output_folio / "engine/bin"
    with gzip.open(source_folio / "soffice.data.js.metadata.gz", "rt") as metadata_folio:
        layout_folio = json.load(metadata_folio)
    lazy_folio = (source_folio / "soffice.lazy").read_bytes()
    if not lazy_folio.startswith(b"LAZY"):
        raise ValueError("无法识别引擎资源索引。")
    index_size_folio, = struct.unpack_from("<I", lazy_folio, 4)
    index_end_folio = 8 + index_size_folio
    entries_folio = json.loads(lazy_folio[8:index_end_folio])
    with gzip.open(bin_folio / "soffice.data.gz", "wb", compresslevel=6) as combined_folio:
        with gzip.open(source_folio / "soffice.data.gz", "rb") as base_folio:
            shutil.copyfileobj(base_folio, combined_folio)
        for entry_folio in entries_folio:
            start_folio = index_end_folio + entry_folio["o"]
            part_folio = zlib.decompress(lazy_folio[start_folio:start_folio + entry_folio["n"]], -15)
            if len(part_folio) != entry_folio["s"]:
                raise ValueError("引擎资源解压不完整。")
            append_folio(combined_folio, layout_folio, entry_folio["p"], part_folio)
        font_folio = "NotoSansCJKsc-Regular.otf"
        append_folio(combined_folio, layout_folio, "/instdir/share/fonts/truetype/" + font_folio,
                     (source_folio / font_folio).read_bytes())
    (bin_folio / "soffice.data.js.metadata").write_text(json.dumps(layout_folio), encoding="utf-8")
    index_folio = output_folio / "index.html"
    html_folio = index_folio.read_text(encoding="utf-8")
    index_folio.write_text(html_folio.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-conversion="browser">', 1),
                           encoding="utf-8")


def append_folio(bundle_folio, layout_folio: dict, name_folio: str, data_folio: bytes) -> None:
    """将资源追加至数据包，并用实际偏移量更新索引。"""
    start_folio = bundle_folio.tell()
    bundle_folio.write(data_folio)
    end_folio = bundle_folio.tell()
    layout_folio["files"].append({"filename": name_folio, "start": start_folio, "end": end_folio})
    layout_folio["remote_package_size"] = end_folio


if __name__ == "__main__":
    pack_folio(Path(sys.argv[1]), Path(sys.argv[2]))
