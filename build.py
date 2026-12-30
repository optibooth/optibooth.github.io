#!/usr/bin/env python3
"""Builds the website (https://optibooth.github.io/) into _site/.

Usage: python3 build.py      (standard library only)

One template, one text file per language: i18n/en.json becomes /, i18n/de.json becomes /de/.
The build fails if a text is missing, left over or if a local link leads nowhere.
"""
import base64
import hashlib
import html
import json
import math
import os
import re
import shutil
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "_site"
SITE = "https://optibooth.github.io/"
PAGES = {"en": "", "de": "de/"}  # language -> folder
RELEASES = "https://github.com/optibooth/optibooth/releases/latest"

# On the start page: visitors whose browser prefers another language of the website get that one. Nothing is stored:
# whoever comes from one of our own pages chose the language there and keeps it, also after a reload.
CHOOSE_LANGUAGE = """
const folders = %s;
const wanted = navigator.languages.map((tag) => tag.slice(0, 2).toLowerCase()).find((tag) => tag in folders);
const from = document.referrer && new URL(document.referrer);
const chosen = from && from.origin === location.origin && Object.values(folders).some((folder) => from.pathname === "/" + folder);
if (folders[wanted] && !chosen) {
  document.documentElement.hidden = true;
  location.replace(folders[wanted] + location.search + location.hash);
}
""" % json.dumps(PAGES)


def fingerprint(name):
    """Goes into the address of a file: browsers keep files for ten minutes, a new page must not meet an old style."""
    return hashlib.sha256((HERE / name).read_bytes()).hexdigest()[:10]


NOT_FOUND = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found · Optibooth</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?{style_version}">
<body class="lost">
<h1>404</h1>
<p class="lead">This page does not exist. <span lang="de">Diese Seite gibt es nicht.</span></p>
<p><a class="button" href="/">Optibooth</a></p>
</body>
</html>
"""


# The website lived in a subfolder for a day; old links still arrive.
MOVED = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Optibooth</title>
<link rel="canonical" href="{url}">
<meta http-equiv="refresh" content="0; url={url}">
<p><a href="{url}">Optibooth</a></p>
</html>
"""


def latest_apk():
    """Address of the newest published APK and a short description. Its name contains the version, so it is looked up here.

    Without a network the buttons lead to the release page; the published website must not do that, see REQUIRE_APK.
    """
    request = urllib.request.Request("https://api.github.com/repos/optibooth/optibooth/releases/latest", headers={"User-Agent": "website-build"})
    if token := os.environ.get("GITHUB_TOKEN"):
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            release = json.load(answer)
        apk = next(a for a in release["assets"] if a["name"].endswith(".apk"))
        return apk["browser_download_url"], f'Version {release["tag_name"].removeprefix("v")}, {apk["size"] / 1e6:.0f} MB'
    except (OSError, StopIteration) as error:
        if os.environ.get("REQUIRE_APK"):
            sys.exit(f"No APK in the latest release: {error!r}")
        print(f"No APK found ({error!r}), the buttons lead to {RELEASES}")
        return RELEASES, ""


def garland():
    """Fairy lights on three hanging arcs."""
    arcs = [(-20, 470, 74), (470, 1000, 96), (1000, 1460, 66)]
    path, lamps = [], []
    for left, right, sag in arcs:
        path.append(f"M{left} 0Q{(left + right) // 2} {2 * sag} {right} 0")
        for i in range(1, 9):
            t = i / 9
            x, y = left + (right - left) * t, 4 * sag * t * (1 - t) + 9 + 3 * math.sin(i * 2)
            lamps.append(f'<g><circle class="halo" cx="{x:.0f}" cy="{y:.0f}" r="17"/><circle cx="{x:.0f}" cy="{y:.0f}" r="4.5"/></g>')
    return f'<svg class="garland" viewBox="0 0 1440 120" aria-hidden="true"><path d="{"".join(path)}"/>{"".join(lamps)}</svg>'


FONTS = {"SERIF": "Cormorant Garamond", "DISPLAY": "DM Serif Display", "SANS": "Jost", "SCRIPT": "Great Vibes", "HAND": "Caveat", "STAMP": "Stamp"}


def frame_svg(frame, root, title):
    """One frame of the app, drawn like the app does it: photo in the opening, frame on top, live texts."""
    x, y, w, h = frame["window"]
    lines = []
    for t in frame["texts"]:
        extra = f' transform="rotate({t["rotate"]} {t["x"]} {t["y"]})"' if "rotate" in t else ""
        extra += f' letter-spacing="{t["tracking"]}em"' if "tracking" in t else ""
        extra += ' data-caps=""' if "caps" in t else ""
        extra += f' data-date="{t["format"]}"' if t["kind"] == "DATE" else ""
        # booth.js fills in the date and makes longer titles smaller.
        words = "" if t["kind"] == "DATE" else title.upper() if "caps" in t else title
        line = (f'x="{t["x"]}" y="{t["y"]}" font-family="{FONTS[t["font"]]}" font-size="{t["size"]}" text-anchor="{t["anchor"]}"'
                f' data-size="{t["size"]}" data-width="{t["width"]}"{extra}>{html.escape(words)}</text>')
        if "glow" in t:
            lines.append(f'<filter id="glow"><feGaussianBlur stdDeviation="{t["size"] * .13:.0f}"/></filter>'
                         f'<text fill="{t["glow"]}" filter="url(#glow)" {line}')
        lines.append(f'<text fill="{t["color"]}" {line}')
    return (f'<svg class="framed" viewBox="0 0 1800 1200" aria-hidden="true" data-frame="{frame["id"]}"'
            f' data-occasion="{frame["occasion"]}" data-who="{frame.get("who", "wm")}">'
            f'<image class="photo" href="{root}img/photo-{frame["photo"]}.webp" x="{x}" y="{y}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice"/>'
            f'<g class="over"><image href="{root}frames/{frame["id"]}.svg" width="1800" height="1200"/>{"".join(lines)}</g></svg>')


def frames(lang, root, title):
    """The buttons to choose a frame. The first one is also the large picture."""
    designs = json.loads((HERE / "frames/frames.json").read_text(encoding="utf-8"))
    picks = "".join(
        f'<button type="button" aria-pressed="{str(not i).lower()}" aria-label="{html.escape(d["labels"][lang])}">{frame_svg(d, root, title)}</button>'
        for i, d in enumerate(designs))
    return {"frame_picks": picks, "frame_first": frame_svg(designs[0], root, title), "frame_name": html.escape(designs[0]["labels"][lang])}


def titles(lang):
    """What booth.js needs to write titles into the pictures: names, titles for each occasion, and the places in the pictures."""
    texts = json.loads((HERE / "titles.json").read_text(encoding="utf-8"))
    pictures = json.loads((HERE / "lettering.json").read_text(encoding="utf-8"))
    for name, picture in pictures.items():
        if not (HERE / f"img/{name}.webp").is_file() or picture["occasion"] not in texts[lang]:
            sys.exit(f"lettering.json: {name} has no picture or no titles")
        for line in picture["texts"]:
            line["font"] = FONTS[line["font"]]
    # Screens exist once for each language.
    pictures = {name: p for name, p in pictures.items() if name.startswith("print-") or name.endswith("-de") == (lang == "de")}
    data = {"women": texts["women"], "men": texts["men"], "titles": texts[lang], "pictures": pictures}
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def page(template, lang, apk):
    folder = PAGES[lang]
    texts = json.loads((HERE / f"i18n/{lang}.json").read_text(encoding="utf-8"))
    built_in = {
        "lang": lang,
        "site": SITE,
        "canonical": SITE + folder,
        "root": "../" if folder else "",
        "other_url": "../" if folder else "de/",
        "garland": "",
        "frame_picks": "",
        "frame_first": "",
        "frame_name": "",
        "titles": "",
        "style_version": fingerprint("style.css"),
        "script_version": fingerprint("booth.js"),
        "script_hash": "",
        "choose_language": "",
        "apk_url": apk[0],
        "apk_info": apk[1],
    }
    used = set(re.findall(r"{{(\w+)}}", template))
    missing, unused = used - texts.keys() - built_in.keys(), texts.keys() - used
    if missing or unused:
        sys.exit(f"i18n/{lang}.json: missing {sorted(missing)}, not in template.html {sorted(unused)}")
    values = {key: html.escape(text) for key, text in (texts | built_in).items()}
    # Markup, not texts
    if not folder:
        digest = base64.b64encode(hashlib.sha256(CHOOSE_LANGUAGE.encode()).digest()).decode()
        values["script_hash"] = f" 'sha256-{digest}'"
        values["choose_language"] = f"<script>{CHOOSE_LANGUAGE}</script>\n"
    values["garland"] = garland()
    values["titles"] = titles(lang)
    values |= frames(lang, built_in["root"], texts["frames_sample"])
    return re.sub(r"{{(\w+)}}", lambda m: values[m[1]], template)


def check_links(path):
    for link in re.findall(r'(?:src|href)="([^"]+)"', path.read_text(encoding="utf-8")):
        if link.startswith(("https://", "#")):
            continue
        link = link.partition("?")[0]
        target = OUT / link.removeprefix("/") if link.startswith("/") else path.parent / link
        if not (target / "index.html" if target.is_dir() else target).is_file():
            sys.exit(f"{path.relative_to(HERE)}: {link} does not exist")


def main():
    OUT.mkdir(exist_ok=True)
    for name in ("style.css", "booth.js", "icon.svg", "icon-180.png"):
        shutil.copy(HERE / name, OUT)
    shutil.copytree(HERE / "img", OUT / "img", dirs_exist_ok=True)
    shutil.copytree(HERE / "frames", OUT / "frames", ignore=shutil.ignore_patterns("*.json"), dirs_exist_ok=True)
    shutil.copytree(HERE / "fonts", OUT / "fonts", ignore=shutil.ignore_patterns("*.txt"), dirs_exist_ok=True)
    # The font license has to travel with the fonts.
    (OUT / "fonts/licenses.txt").write_text(
        "\n\n".join(path.read_text(encoding="utf-8") for path in sorted((HERE / "fonts").glob("OFL-*.txt"))), encoding="utf-8")

    template = (HERE / "template.html").read_text(encoding="utf-8")
    apk = latest_apk()
    for lang, folder in PAGES.items():
        (OUT / folder).mkdir(exist_ok=True)
        (OUT / folder / "index.html").write_text(page(template, lang, apk), encoding="utf-8")
        (OUT / "optibooth" / folder).mkdir(parents=True, exist_ok=True)
        (OUT / "optibooth" / folder / "index.html").write_text(MOVED.format(url=SITE + folder), encoding="utf-8")
    (OUT / "404.html").write_text(NOT_FOUND.format(style_version=fingerprint("style.css")), encoding="utf-8")
    urls = "".join(f"<url><loc>{SITE}{folder}</loc></url>" for folder in PAGES.values())
    (OUT / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n',
        encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n", encoding="utf-8")
    for path in OUT.rglob("*.html"):
        check_links(path)
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{OUT.relative_to(HERE)}: {size // 1024} KB")


if __name__ == "__main__":
    main()
