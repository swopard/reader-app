# Voice Reader

A simple browser app for listening to articles. Paste an article's text — or a
link to it — hit Play, and it's read aloud using your browser's built-in
text-to-speech engine (the Web Speech API).

## Features

- Paste, type, or load a `.txt` file into the text box
- Paste a link to an online article and only its main text is loaded —
  navigation, ads, sidebars, captions, comments and footers are left out
- Play / Pause / Stop controls
- Voice, speed, pitch, and volume controls
- Live word highlighting as it's read
- Draft text and settings are remembered between visits (via `localStorage`)

## Running it

No build step or dependencies required — it's a static site.

```bash
# from the project directory
python3 -m http.server 8000
# or: npx serve .
```

Then open http://localhost:8000 in a modern browser (Chrome, Edge, or Safari
have the best Web Speech API support; Firefox support varies by platform).

You can also just open `index.html` directly in a browser, though some
browsers restrict clipboard access (the "Paste from clipboard" button) on
`file://` pages — pasting directly into the text box with Ctrl/Cmd+V always
works.

## Article links

Browsers don't let one site read another site's pages directly, and this app
has no server of its own, so a link is fetched through a public CORS proxy
([allorigins](https://allorigins.win/), then
[codetabs](https://codetabs.com/cors-proxy/cors-proxy.html) as a backup). The
main text is then extracted in your browser with Mozilla's
[Readability](https://github.com/mozilla/readability) (the engine behind
Firefox Reader View, vendored in `vendor/`). If neither proxy works, or the
page builds its article with JavaScript, it falls back to
[Jina Reader](https://github.com/jina-ai/reader), which renders the page first.

This means the **link** you fetch is sent to those services; text you paste
directly never leaves your browser. Paywalled pages, and sites that block
automated access, can't be fetched — copy and paste their text instead.

## Notes

- Available voices depend on your OS/browser. The voice list populates once
  the browser reports its installed voices (this can take a moment on first
  load).
- Long articles are automatically split into smaller chunks for the speech
  engine, which avoids a known Chrome bug where speech can stop unexpectedly
  on very long text.
