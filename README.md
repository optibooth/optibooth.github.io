# optibooth.github.io

The website of [Optibooth](https://github.com/optibooth/optibooth): <https://optibooth.github.io>

- `template.html`: the page, once for all languages
- `titles.json`: titles for each occasion and first names; every visit draws other ones
- `lettering.json`: where `booth.js` writes title and date into the pictures, with the fonts, sizes and colors of the app. The pictures themselves have no title. Pictures without an entry stay as they are
- `i18n/en.json`, `i18n/de.json`: the texts. A missing or unused one fails the build
- `booth.js`: the booth that works in the browser, the story, the loose prints, the frames
- `frames/`: ten frames from `app/src/main/assets/frames/` in the app repository (the `_wide` files; `frames.json` is an excerpt of `designs.json`)
- `img/`: `print-*` are smaller copies of `store/github/src/` in the app repository, `screen-*` are screenshots of the app in English and German (`-de`), 720 px wide; `qr-start.svg` leads to `https://optibooth.github.io/#start`

Look at it locally (Python 3, nothing to install):

```bash
python3 build.py && python3 -m http.server -d _site
```

Changes on `main` are published by [the workflow](.github/workflows/pages.yml). It also runs once a day, because the download buttons lead straight to the APK of the newest published release, and its address contains the version. To update them at once after a release: `gh workflow run pages.yml`. GitHub switches the daily run off after 60 days without a change in this repository; the buttons then keep loading the last version they know.

The call for testers and the button for Google Play come and go by themselves (`parts()` in `build.py`): as long as the store page answers 404, the website asks for testers, if the repository variable `TESTER_GROUP` holds the name of the Google group (the part before `@googlegroups.com`). Once everybody can open the store page, the next daily run shows the button instead. Look at both locally: `PLAY_PUBLIC=0 TESTER_GROUP=name python3 build.py`, `PLAY_PUBLIC=1 python3 build.py`.

The start page leads visitors whose browser prefers German to `/de/`; the link to the other language always works, because the page sees where a visitor comes from (see `CHOOSE_LANGUAGE` in `build.py`).

The page loads nothing from other hosts, sets no cookies and counts nobody. Pictures taken with the visitor's camera and the title typed into the frames stay in the browser; the content security policy forbids the page to send anything.

The people in the pictures are AI-generated. License: see [LICENSING.md](https://github.com/optibooth/optibooth/blob/main/LICENSING.md); fonts: SIL Open Font License, see `fonts/` (`Stamp` is a subset of Share Tech Mono, renamed because the license reserves the name).
