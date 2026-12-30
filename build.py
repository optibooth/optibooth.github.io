#!/usr/bin/env python3
"""Builds the website (https://optibooth.github.io/) into _site/.

Usage: python3 build.py      (standard library only)

One template, one text file per language: i18n/en.json becomes /, i18n/de.json becomes /de/.
The build fails if a text is missing, left over or if a local link leads nowhere.
"""
import html
import json
import math
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "_site"
SITE = "https://optibooth.github.io/"
PAGES = {"en": "", "de": "de/"}  # language -> folder

NOT_FOUND = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found · Optibooth</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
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


def page(template, lang):
    folder = PAGES[lang]
    texts = json.loads((HERE / f"i18n/{lang}.json").read_text(encoding="utf-8"))
    built_in = {
        "lang": lang,
        "site": SITE,
        "canonical": SITE + folder,
        "root": "../" if folder else "",
        "other_url": "../" if folder else "de/",
        "garland": "",
    }
    used = set(re.findall(r"{{(\w+)}}", template))
    missing, unused = used - texts.keys() - built_in.keys(), texts.keys() - used
    if missing or unused:
        sys.exit(f"i18n/{lang}.json: missing {sorted(missing)}, not in template.html {sorted(unused)}")
    values = {key: html.escape(text) for key, text in (texts | built_in).items()}
    values["garland"] = garland()  # markup, not a text
    return re.sub(r"{{(\w+)}}", lambda m: values[m[1]], template)


def check_links(path):
    for link in re.findall(r'(?:src|href)="([^"]+)"', path.read_text(encoding="utf-8")):
        if link.startswith(("https://", "#")):
            continue
        target = OUT / link.removeprefix("/") if link.startswith("/") else path.parent / link
        if not (target / "index.html" if target.is_dir() else target).is_file():
            sys.exit(f"{path.relative_to(HERE)}: {link} does not exist")


def main():
    OUT.mkdir(exist_ok=True)
    for name in ("style.css", "booth.js", "icon.svg", "icon-180.png"):
        shutil.copy(HERE / name, OUT)
    shutil.copytree(HERE / "img", OUT / "img", dirs_exist_ok=True)
    shutil.copytree(HERE / "fonts", OUT / "fonts", ignore=shutil.ignore_patterns("*.txt"), dirs_exist_ok=True)
    # The font license has to travel with the fonts.
    (OUT / "fonts/licenses.txt").write_text(
        "\n\n".join(path.read_text(encoding="utf-8") for path in sorted((HERE / "fonts").glob("OFL-*.txt"))), encoding="utf-8")

    template = (HERE / "template.html").read_text(encoding="utf-8")
    for lang, folder in PAGES.items():
        (OUT / folder).mkdir(exist_ok=True)
        (OUT / folder / "index.html").write_text(page(template, lang), encoding="utf-8")
        (OUT / "optibooth" / folder).mkdir(parents=True, exist_ok=True)
        (OUT / "optibooth" / folder / "index.html").write_text(MOVED.format(url=SITE + folder), encoding="utf-8")
    (OUT / "404.html").write_text(NOT_FOUND, encoding="utf-8")
    urls = "".join(f"<url><loc>{SITE}{folder}</loc></url>" for folder in PAGES.values())
    (OUT / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n',
        encoding="utf-8")
    for path in OUT.rglob("*.html"):
        check_links(path)
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{OUT.relative_to(HERE)}: {size // 1024} KB")


if __name__ == "__main__":
    main()
