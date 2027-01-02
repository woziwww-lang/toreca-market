#!/usr/bin/env python3
"""从开源字体里取出标题用到的字，生成 app/fonts/title-*.woff2。

改了 lib/title-keys.json 里任何一句文字之后要重跑，否则 test/messages.test.ts 会失败。
准备：pip install fonttools brotli；把下面三个 npm 包解开到 FONT_SRC 目录：
  @fontsource/dela-gothic-one（OFL）→ dela-gothic-one/   @chinese-fonts/dyh（得意黑，OFL）→ dyh/
用法：FONT_SRC=/path/to/fonts python3 scripts/build-title-fonts.py
"""
import glob, json, os, re, tempfile
from fontTools import merge, subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ["FONT_SRC"]
ASCII = "".join(map(chr, range(0x20, 0x7F))) + "“”‘’…"
FONTS = {
    "ja": ("dela-gothic-one/files/*-400-normal.woff2", "Card Title JA"),
    "zh": ("dyh/dist/SmileySans-Oblique/*.woff2", "Card Title ZH"),
}


def titles(locale):
    messages = json.load(open(f"{ROOT}/messages/{locale}.json"))
    out = []
    for key in json.load(open(f"{ROOT}/lib/title-keys.json")):
        node = messages
        for part in key.split("."):
            node = node[part]
        out.append(re.sub(r"\{[^}]*\}", "", node))
    return "".join(out)


def build(pattern, text, name, out):
    """原字体按 unicode 切成了很多小文件，逐个取字再合并。改名是因为 OFL 不允许改过的字体沿用保留名。"""
    need = {ord(c) for c in text if not c.isspace()} | {0x20}
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, path in enumerate(sorted(glob.glob(f"{SRC}/{pattern}"))):
            font = TTFont(path)
            have = need & set(font.getBestCmap())
            if not have:
                continue
            need -= have
            options = subset.Options()
            options.layout_features = ["kern", "palt"]
            options.hinting = False
            sub = subset.Subsetter(options)
            sub.populate(unicodes=have)
            sub.subset(font)
            font.flavor = None
            parts.append(f"{tmp}/{i}.ttf")
            font.save(parts[-1])
        font = merge.Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])
    if need:
        raise SystemExit(f"{name} 缺字：{''.join(map(chr, sorted(need)))}")
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = name.replace(" ", "") if record.nameID == 6 else name
    font.flavor = "woff2"
    font.save(out)
    return "".join(map(chr, sorted(font.getBestCmap())))


chars = {}
for locale, (pattern, name) in FONTS.items():
    text = titles(locale) + ASCII + (titles("en") if locale == "ja" else "")
    chars[locale] = build(pattern, text, name, f"{ROOT}/app/fonts/title-{locale}.woff2")
    print(locale, len(chars[locale]), "字", os.path.getsize(f"{ROOT}/app/fonts/title-{locale}.woff2") // 1024, "KB")
json.dump(chars, open(f"{ROOT}/app/fonts/title-chars.json", "w"), ensure_ascii=False, indent=2)
open(f"{ROOT}/app/fonts/title-chars.json", "a").write("\n")
