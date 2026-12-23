#!/usr/bin/env python3
"""把 Fusion Pixel 12px（OFL-1.1）縮成只含斷界之拳用到的字：ui/pixel-tc.woff2

  npm pack @vp-tw/cjk-web-fonts-fusion-pixel-font && tar xzf *.tgz -C 某資料夾
  pip install fonttools brotli
  python3 web/scripts/build-pixel-font.py 某資料夾/package

介面多了新字就重跑一次；沒收到的字會自動改用系統字型，不會變空白。
"""
import glob, io, pathlib, re, sys
from fontTools import subset, merge
from fontTools.ttLib import TTFont

root = pathlib.Path(__file__).resolve().parents[1] / "public/break-v2"
text = "".join(p.read_text(encoding="utf-8") for g in ("index.html", "ui/*.js", "src/selectScreen.js", "src/game.js", "casino/*.js", "casino/tuning.json") for p in root.glob(g))
chars = {ord(c) for c in text if ord(c) > 126} | set(range(32, 127)) | {ord(c) for c in "　，。！？、：；（）「」・×→←＋－／％…"}
parts, got = [], set()
for f in sorted(glob.glob(f"{sys.argv[1]}/dist/12px/proportional/zh_hant/*.woff2")):
    font = TTFont(f)
    want = (chars & set(font.getBestCmap())) - got
    if not want: continue
    got |= want
    opt = subset.Options(layout_features=[], notdef_outline=True, name_IDs=["*"], drop_tables=["GSUB", "GPOS", "GDEF", "DSIG", "vhea", "vmtx", "BASE"])
    s = subset.Subsetter(opt); s.populate(unicodes=want); s.subset(font)
    font.flavor = None
    tmp = f"/tmp/pxf{len(parts)}.ttf"; font.save(tmp); parts.append(tmp)
out = merge.Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])
out.flavor = "woff2"; out.save(root / "ui/pixel-tc.woff2")
for t in parts: pathlib.Path(t).unlink()
print(len(got), "字", (root / "ui/pixel-tc.woff2").stat().st_size // 1024, "KB；沒有收錄：", "".join(chr(c) for c in sorted(chars - got))[:200])
