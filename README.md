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

## Guided walk

`walk.html` is a separate page for a recorded practice, "Walking with the Five
Elements" (about 26 minutes), linked from the reader's header. It plays one
audio file with an ordinary audio element rather than the speech engine,
because a browser keeps playing audio with the phone locked but pauses a
page's scripts, which the reader needs to move from chunk to chunk.

- The audio lives at `audio/walking-with-the-five-elements.mp3`. It was voiced
  with ElevenLabs, nine sections joined into one track with the walking
  pauses kept in, and carries chapter marks.
- The section start times in `walk.js` were measured from that file; if the
  audio is replaced, update them too.
- The page shows the script to read along, highlights the current section,
  jumps between sections (also from the lock screen) and remembers where you
  stopped.
- On an iPhone, open it in Safari itself: a web app added to the home screen
  goes quiet once it is in the background.
- `walking-with-the-five-elements.txt` is the same script as plain text for
  Voice Reader, with the seed syllables spelled the way browser voices say
  them best. The walk page opens it in the reader in one tap (it writes the
  reader's saved text, asking first if other text is open) or downloads it.

## Notes

- Available voices depend on your OS/browser. The voice list populates once
  the browser reports its installed voices (this can take a moment on first
  load).
- Long articles are automatically split into smaller chunks for the speech
  engine, which avoids a known Chrome bug where speech can stop unexpectedly
  on very long text.
