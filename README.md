# optibooth.github.io

The website of [Optibooth](https://github.com/optibooth/optibooth): <https://optibooth.github.io>

- `template.html`: the page, once for all languages
- `i18n/en.json`, `i18n/de.json`: the texts. A missing or unused one fails the build
- `booth.js`: the booth that works in the browser, the story, the loose prints, the frames
- `frames/`: ten frames from `app/src/main/assets/frames/` in the app repository (the `_wide` files; `frames.json` is an excerpt of `designs.json`)
- `img/`: smaller copies of `store/github/src/` in the app repository

Look at it locally (Python 3, nothing to install):

```bash
python3 build.py && python3 -m http.server -d _site
```

Changes on `main` are published by [the workflow](.github/workflows/pages.yml).

The page loads nothing from other hosts, sets no cookies and counts nobody. Pictures taken with the visitor's camera and the title typed into the frames stay in the browser; the content security policy forbids the page to send anything.

The people in the pictures are AI-generated. License: see [LICENSING.md](https://github.com/optibooth/optibooth/blob/main/LICENSING.md); fonts: SIL Open Font License, see `fonts/` (`Stamp` is a subset of Share Tech Mono, renamed because the license reserves the name).
