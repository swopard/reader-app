(() => {
  const textDisplay = document.getElementById("textDisplay");
  const fileInput = document.getElementById("fileInput");
  const pasteBtn = document.getElementById("pasteBtn");
  const clearBtn = document.getElementById("clearBtn");
  const wordCountEl = document.getElementById("wordCount");
  const urlForm = document.getElementById("urlForm");
  const urlInput = document.getElementById("urlInput");
  const fetchBtn = document.getElementById("fetchBtn");

  const playBtn = document.getElementById("playBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const stopBtn = document.getElementById("stopBtn");

  const voiceSelect = document.getElementById("voiceSelect");
  const rateRange = document.getElementById("rateRange");
  const pitchRange = document.getElementById("pitchRange");
  const volumeRange = document.getElementById("volumeRange");
  const rateValue = document.getElementById("rateValue");
  const pitchValue = document.getElementById("pitchValue");
  const volumeValue = document.getElementById("volumeValue");

  const statusEl = document.getElementById("status");

  const STORAGE_KEYS = {
    text: "voice-reader:text",
    voice: "voice-reader:voice",
    rate: "voice-reader:rate",
    pitch: "voice-reader:pitch",
    volume: "voice-reader:volume",
  };

  const synth = window.speechSynthesis;
  const supported = !!synth;

  let voices = [];
  let chunks = [];
  let spans = [];
  let spanPointer = 0;
  let isPlaying = false;
  let isPaused = false;
  let pauseOffset = 0;
  let playbackToken = 0;
  // The chunk being spoken. Holding it here also keeps its utterance
  // referenced: Chrome can garbage-collect an utterance nothing in JS points
  // to while it's still speaking, and then its "end" event never fires.
  let current = null;
  let watchdogTimer = null;

  const WATCHDOG_INTERVAL_MS = 1000;
  const STALL_MS = 1500;
  const MAX_START_RETRIES = 2;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function getPlainText() {
    return textDisplay.innerText.replace(/ /g, " ");
  }

  function updateWordCount() {
    const text = getPlainText().trim();
    const words = text.length ? text.split(/\s+/).length : 0;
    wordCountEl.textContent = `${words} word${words === 1 ? "" : "s"}`;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function saveDraft() {
    try {
      localStorage.setItem(STORAGE_KEYS.text, getPlainText());
    } catch (e) {
      /* ignore storage errors (e.g. private browsing) */
    }
  }

  function loadDraft() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.text);
      if (saved) {
        textDisplay.innerText = saved;
      }
    } catch (e) {
      /* ignore */
    }
  }

  // ---------- Voices ----------

  function populateVoices() {
    const newVoices = synth.getVoices();
    if (!newVoices.length) return;

    // Preserve whatever is currently selected (it may not be saved to
    // storage yet) so a repeat "voiceschanged" firing doesn't reset the
    // user's pick back to the default voice mid-session.
    const currentlySelected = voiceSelect.selectedOptions[0];
    const preferredURI =
      (currentlySelected && currentlySelected.dataset.uri) || localStorage.getItem(STORAGE_KEYS.voice);

    voices = newVoices;
    voiceSelect.innerHTML = "";
    voices.forEach((voice, i) => {
      const option = document.createElement("option");
      // Some browsers reuse/duplicate voiceURI values across voices, so the
      // option's value is the voice's index in `voices` (always unique) —
      // the voiceURI is kept separately for persisting the choice across
      // reloads.
      option.value = String(i);
      option.dataset.uri = voice.voiceURI;
      option.textContent = `${voice.name} (${voice.lang})${voice.default ? " — default" : ""}`;
      voiceSelect.appendChild(option);
    });

    let indexToSelect = preferredURI ? voices.findIndex((v) => v.voiceURI === preferredURI) : -1;
    if (indexToSelect === -1) indexToSelect = voices.findIndex((v) => v.default);
    if (indexToSelect === -1) indexToSelect = voices.findIndex((v) => v.lang.startsWith("en"));
    if (indexToSelect === -1) indexToSelect = 0;

    voiceSelect.value = String(indexToSelect);
    playBtn.disabled = false;
  }

  if (supported) {
    populateVoices();
    if (synth.onvoiceschanged !== undefined) {
      synth.addEventListener("voiceschanged", populateVoices);
    }
  }

  function getSelectedVoice() {
    const index = Number(voiceSelect.value);
    return Number.isInteger(index) ? voices[index] || null : null;
  }

  // ---------- Text chunking & highlighting ----------

  function chunkText(text, maxLen = 180) {
    const result = [];
    let start = 0;
    const len = text.length;

    while (start < len) {
      let end = Math.min(start + maxLen, len);

      if (end < len) {
        let sentenceEnd = -1;
        for (const marker of [". ", "! ", "? ", ".\n", "!\n", "?\n"]) {
          const i = text.lastIndexOf(marker, end);
          if (i > start && i + marker.length - 1 > sentenceEnd) {
            sentenceEnd = i + marker.length - 1;
          }
        }
        if (sentenceEnd > start) {
          end = sentenceEnd;
        } else {
          const spaceBoundary = text.lastIndexOf(" ", end);
          if (spaceBoundary > start) end = spaceBoundary + 1;
        }
      }

      result.push({ text: text.slice(start, end), startOffset: start });
      start = end;
    }

    return result;
  }

  function buildWordSpans(text) {
    const wordRe = /\S+/g;
    let html = "";
    let cursor = 0;
    let match;

    while ((match = wordRe.exec(text))) {
      html += escapeHtml(text.slice(cursor, match.index));
      const start = match.index;
      const end = start + match[0].length;
      html += `<span class="word" data-start="${start}" data-end="${end}">${escapeHtml(match[0])}</span>`;
      cursor = end;
    }
    html += escapeHtml(text.slice(cursor));

    textDisplay.innerHTML = html;
    spans = Array.from(textDisplay.querySelectorAll(".word")).map((el) => ({
      el,
      start: Number(el.dataset.start),
      end: Number(el.dataset.end),
    }));
    spanPointer = 0;
  }

  function clearHighlight() {
    const current = textDisplay.querySelector(".word-highlight");
    if (current) current.classList.remove("word-highlight");
  }

  function highlightAt(globalIndex) {
    if (!spans.length) return;
    while (spanPointer < spans.length - 1 && spans[spanPointer].end <= globalIndex) {
      spanPointer++;
    }
    clearHighlight();
    const target = spans[spanPointer].el;
    target.classList.add("word-highlight");
    target.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // ---------- Playback ----------

  function stopWatchdog() {
    if (watchdogTimer) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
  }

  // Bumps the token before cancelling, so events the cancel triggers on the
  // old utterance are ignored instead of advancing playback.
  function stopSpeech() {
    playbackToken++;
    current = null;
    stopWatchdog();
    if (synth) synth.cancel();
  }

  // Chrome cuts some voices off after ~15s of continuous speech, so chunks
  // shrink at slower speeds to keep each one well under that.
  function chunkLengthForRate() {
    const rate = parseFloat(rateRange.value) || 1;
    return Math.max(80, Math.round(180 * Math.min(rate, 1)));
  }

  // Speech engines don't always report that a chunk finished: the "end"
  // event can go missing, and an utterance spoken right after cancel() can
  // be silently dropped. When the engine has gone quiet with no word of the
  // chunk ending, move on (or retry a chunk that never started) instead of
  // waiting forever.
  function checkForStall() {
    const state = current;
    if (!isPlaying || !state || state.token !== playbackToken) return;
    const now = Date.now();
    if (synth.speaking || synth.pending) {
      state.idleTicks = 0;
      return;
    }
    if (now - state.lastActivity < STALL_MS) return;
    state.idleTicks++;
    if (state.idleTicks < 2) return;

    if (state.started) {
      state.finish();
    } else if (state.retries < MAX_START_RETRIES) {
      speakChunkAt(state.index, state.token, state.retries + 1);
    } else {
      setStatus("The speech engine stopped responding — try another voice, or reload the page.");
      resetPlaybackUI();
    }
  }

  function startWatchdog() {
    stopWatchdog();
    watchdogTimer = setInterval(checkForStall, WATCHDOG_INTERVAL_MS);
  }

  function resetPlaybackUI() {
    isPlaying = false;
    isPaused = false;
    pauseOffset = 0;
    stopSpeech();
    playBtn.disabled = false;
    playBtn.textContent = "▶ Play";
    pauseBtn.disabled = true;
    pauseBtn.textContent = "⏸ Pause";
    stopBtn.disabled = true;
    textDisplay.setAttribute("contenteditable", "true");
  }

  // Speaks one chunk at a time, only queuing the next utterance once the
  // current one finishes. Queuing every chunk upfront (the previous
  // approach) breaks down on long articles: browsers — Chrome especially —
  // can silently stall, skip, or stop entirely once dozens of
  // SpeechSynthesisUtterance objects are queued at once.
  function speakChunkAt(index, token, retries = 0) {
    if (token !== playbackToken) return; // a newer playback session superseded this one

    if (index >= chunks.length) {
      clearHighlight();
      setStatus("Finished reading.");
      resetPlaybackUI();
      return;
    }

    const chunk = chunks[index];
    const voice = getSelectedVoice();
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    if (voice) {
      utterance.voice = voice;
      // Some browsers (notably Safari/iOS) fall back to a default voice
      // if `lang` doesn't match the chosen voice's language.
      utterance.lang = voice.lang;
    }
    utterance.rate = parseFloat(rateRange.value);
    utterance.pitch = parseFloat(pitchRange.value);
    utterance.volume = parseFloat(volumeRange.value);

    const state = {
      utterance,
      index,
      token,
      retries,
      started: false,
      idleTicks: 0,
      lastActivity: Date.now(),
      // Only the chunk that is still current may advance, so a late "end"
      // from a chunk the watchdog already moved past can't skip ahead.
      finish() {
        if (current !== state || token !== playbackToken) return;
        speakChunkAt(index + 1, token);
      },
    };
    const isCurrent = () => current === state && token === playbackToken;
    const markActive = () => {
      state.started = true;
      state.lastActivity = Date.now();
    };

    utterance.onboundary = (event) => {
      if (!isCurrent()) return;
      markActive();
      if (event.name && event.name !== "word") return;
      highlightAt(chunk.startOffset + event.charIndex);
    };

    utterance.onstart = () => {
      if (!isCurrent()) return;
      markActive();
      setStatus(`Reading… (${index + 1}/${chunks.length})`);
    };

    // "interrupted"/"canceled" that we didn't cause (ours bump the token
    // first) means the engine dropped the chunk; the watchdog moves on.
    utterance.onerror = (e) => {
      if (!isCurrent()) return;
      if (e.error === "interrupted" || e.error === "canceled") return;
      setStatus(`Speech error: ${e.error}`);
      resetPlaybackUI();
    };

    utterance.onend = () => state.finish();

    current = state;
    synth.speak(utterance);
  }

  // fromOffset resumes playback from a character offset into the full text
  // (used after Pause) instead of starting over from the beginning. Native
  // speechSynthesis.pause()/resume() is unreliable across browsers (it can
  // silently no-op or fail to resume), so pausing fully cancels playback and
  // remembers where to pick back up instead.
  function startPlayback(fromOffset = 0) {
    const fullText = getPlainText();
    const text = fullText.trim();
    if (!text) {
      setStatus("Paste some text first.");
      return;
    }

    stopSpeech();
    const token = playbackToken;

    if (fromOffset > 0) {
      spanPointer = spans.findIndex((s) => s.start >= fromOffset);
      if (spanPointer === -1) spanPointer = Math.max(spans.length - 1, 0);
    } else {
      buildWordSpans(fullText);
    }

    chunks = chunkText(fullText.slice(fromOffset), chunkLengthForRate()).map((c) => ({
      text: c.text,
      startOffset: c.startOffset + fromOffset,
    }));

    isPlaying = true;
    playBtn.disabled = true;
    pauseBtn.disabled = false;
    stopBtn.disabled = false;
    textDisplay.setAttribute("contenteditable", "false");
    setStatus("Reading…");
    startWatchdog();

    speakChunkAt(0, token);
  }

  playBtn.addEventListener("click", () => {
    if (isPaused) {
      const resumeFrom = pauseOffset;
      isPaused = false;
      pauseOffset = 0;
      startPlayback(resumeFrom);
      return;
    }
    startPlayback();
  });

  pauseBtn.addEventListener("click", () => {
    if (!isPlaying) return;
    // Remember the word currently being read so Play can resume from here.
    pauseOffset = spans[spanPointer] ? spans[spanPointer].start : 0;
    stopSpeech();
    isPlaying = false;
    isPaused = true;
    playBtn.disabled = false;
    playBtn.textContent = "▶ Resume";
    pauseBtn.disabled = true;
    setStatus("Paused.");
  });

  stopBtn.addEventListener("click", () => {
    clearHighlight();
    setStatus("Stopped.");
    resetPlaybackUI();
  });

  // ---------- Settings ----------

  rateRange.addEventListener("input", () => {
    rateValue.textContent = `${parseFloat(rateRange.value).toFixed(1)}x`;
    localStorage.setItem(STORAGE_KEYS.rate, rateRange.value);
  });

  pitchRange.addEventListener("input", () => {
    pitchValue.textContent = parseFloat(pitchRange.value).toFixed(1);
    localStorage.setItem(STORAGE_KEYS.pitch, pitchRange.value);
  });

  volumeRange.addEventListener("input", () => {
    volumeValue.textContent = `${Math.round(parseFloat(volumeRange.value) * 100)}%`;
    localStorage.setItem(STORAGE_KEYS.volume, volumeRange.value);
  });

  voiceSelect.addEventListener("change", () => {
    const voice = getSelectedVoice();
    if (voice) localStorage.setItem(STORAGE_KEYS.voice, voice.voiceURI);
  });

  function restoreSettings() {
    const rate = localStorage.getItem(STORAGE_KEYS.rate);
    const pitch = localStorage.getItem(STORAGE_KEYS.pitch);
    const volume = localStorage.getItem(STORAGE_KEYS.volume);
    if (rate) {
      rateRange.value = rate;
      rateValue.textContent = `${parseFloat(rate).toFixed(1)}x`;
    }
    if (pitch) {
      pitchRange.value = pitch;
      pitchValue.textContent = parseFloat(pitch).toFixed(1);
    }
    if (volume) {
      volumeRange.value = volume;
      volumeValue.textContent = `${Math.round(parseFloat(volume) * 100)}%`;
    }
  }

  // ---------- Text input handling ----------

  textDisplay.addEventListener("input", () => {
    updateWordCount();
    saveDraft();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      textDisplay.innerText = String(reader.result);
      updateWordCount();
      saveDraft();
      setStatus(`Loaded "${file.name}".`);
    };
    reader.readAsText(file);
    fileInput.value = "";
  });

  // ---------- Article links ----------

  const FETCH_TIMEOUT_MS = 20000;
  const MIN_ARTICLE_CHARS = 200;
  // Browsers won't let this page read other sites' pages directly (CORS) and
  // the app has no server of its own, so pages are fetched through public
  // proxies that add the needed headers, tried in order.
  const HTML_PROXIES = [
    (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  ];
  const BLOCK_SELECTOR = "h1,h2,h3,h4,h5,h6,p,li,blockquote,pre";
  // Sign-up boxes, cookie notices and the like that Readability's own
  // filters let through. Deliberately narrow ("subscriber"/"paywall" also
  // mark real article sections on some sites), and the length cap keeps a
  // whole article container from being dropped over a matching class name.
  const CLUTTER_PATTERN = /newsletter|sign-?up|cookie|consent|promo/i;
  const CLUTTER_MAX_CHARS = 600;

  let articleRequest = 0;

  function normalizeSpace(str) {
    return str.replace(/\s+/g, " ").trim();
  }

  function looksLikeUrl(text) {
    return /^https?:\/\/\S+$/i.test(text.trim());
  }

  function normalizeUrl(raw) {
    let value = raw.trim();
    if (!value || /\s/.test(value)) return null;
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    try {
      const url = new URL(value);
      const isWeb = url.protocol === "http:" || url.protocol === "https:";
      return isWeb && url.hostname.includes(".") ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  async function fetchText(resource) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(resource, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  // Keeps only the innermost text blocks (so a <li> wrapping a <p> isn't read
  // twice) and drops image captions, which aren't part of the article body.
  function htmlToParagraphs(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const blocks = Array.from(doc.body.querySelectorAll(BLOCK_SELECTOR)).filter(
      (el) => !el.querySelector(BLOCK_SELECTOR) && !el.closest("figure, figcaption")
    );
    const paragraphs = blocks.map((el) => normalizeSpace(el.textContent)).filter(Boolean);
    if (paragraphs.length) return paragraphs;
    const whole = normalizeSpace(doc.body.textContent);
    return whole ? [whole] : [];
  }

  // Parsed with DOMParser, which never runs the page's scripts or loads its
  // images; only plain text from the result ever reaches the live page.
  function extractWithReadability(html, url) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const base = doc.createElement("base");
    base.href = url;
    doc.head.prepend(base);
    doc.querySelectorAll("[class], [id]").forEach((el) => {
      const names = `${el.getAttribute("class") || ""} ${el.id}`;
      if (CLUTTER_PATTERN.test(names) && el.textContent.length < CLUTTER_MAX_CHARS) el.remove();
    });
    const article = new Readability(doc).parse();
    if (!article || !article.content) return null;
    return { title: normalizeSpace(article.title || ""), paragraphs: htmlToParagraphs(article.content) };
  }

  function markdownToParagraphs(md) {
    return md
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s*/gm, "")
      .replace(/^\s*([=\-*_]\s*){3,}$/gm, "")
      .replace(/^\s*>\s?/gm, "")
      .replace(/^\s*[-*+]\s+(.*)$/gm, "\n$1\n")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/\*(\S[^*]*?)\*/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .split(/\n\s*\n/)
      .map(normalizeSpace)
      .filter(Boolean);
  }

  // Jina Reader renders the page in a real browser and extracts the article
  // itself, so it also copes with sites that build their pages in JavaScript.
  async function fetchViaJina(url) {
    const md = await fetchText(`https://r.jina.ai/${url}`);
    const title = (md.match(/^Title:\s*(.+)$/m) || [])[1] || "";
    const marker = "Markdown Content:";
    const at = md.indexOf(marker);
    const content = at === -1 ? md : md.slice(at + marker.length);
    return { title: normalizeSpace(title), paragraphs: markdownToParagraphs(content) };
  }

  function isSubstantial(article) {
    return !!article && article.paragraphs.join(" ").length >= MIN_ARTICLE_CHARS;
  }

  async function extractArticle(url) {
    for (const proxy of HTML_PROXIES) {
      try {
        const article = extractWithReadability(await fetchText(proxy(url)), url);
        if (isSubstantial(article)) return article;
      } catch (e) {
        /* try the next source */
      }
    }
    const article = await fetchViaJina(url);
    if (isSubstantial(article)) return article;
    throw new Error("No article text found");
  }

  function articleToText({ title, paragraphs }) {
    const titleRepeated = paragraphs.length && paragraphs[0].toLowerCase() === title.toLowerCase();
    return (title && !titleRepeated ? [title, ...paragraphs] : paragraphs).join("\n\n");
  }

  function setFetching(on) {
    fetchBtn.disabled = on;
    urlInput.disabled = on;
    fetchBtn.textContent = on ? "[ Fetching… ]" : "[ Fetch article ]";
  }

  async function loadArticleFromUrl(rawUrl) {
    const url = normalizeUrl(rawUrl);
    if (!url) {
      setStatus("That doesn't look like a valid link.");
      return;
    }
    urlInput.value = url;
    const request = ++articleRequest;
    setFetching(true);
    setStatus(`Fetching article from ${new URL(url).hostname}…`);

    try {
      const article = await extractArticle(url);
      if (request !== articleRequest) return;
      if (isPlaying || isPaused) resetPlaybackUI();
      textDisplay.innerText = articleToText(article);
      textDisplay.scrollTop = 0;
      updateWordCount();
      saveDraft();
      setStatus(`Loaded ${article.title ? `"${article.title}"` : "the article"} — press Play to listen.`);
    } catch (e) {
      if (request !== articleRequest) return;
      setStatus(
        "Couldn't get the article from that link — some sites block automated access. Open it, copy the text and paste it here instead."
      );
    } finally {
      if (request === articleRequest) setFetching(false);
    }
  }

  urlForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadArticleFromUrl(urlInput.value);
  });

  function fetchIfPastedUrl(e) {
    const pasted = (e.clipboardData && e.clipboardData.getData("text/plain")) || "";
    if (!looksLikeUrl(pasted)) return;
    e.preventDefault();
    loadArticleFromUrl(pasted);
  }

  urlInput.addEventListener("paste", fetchIfPastedUrl);
  textDisplay.addEventListener("paste", fetchIfPastedUrl);

  pasteBtn.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (looksLikeUrl(text)) {
        loadArticleFromUrl(text);
      } else if (text) {
        textDisplay.innerText = text;
        updateWordCount();
        saveDraft();
        setStatus("Pasted from clipboard.");
      }
    } catch (e) {
      setStatus("Clipboard access denied — try pasting directly into the text box (Ctrl/Cmd+V).");
    }
  });

  clearBtn.addEventListener("click", () => {
    articleRequest++;
    setFetching(false);
    urlInput.value = "";
    resetPlaybackUI();
    textDisplay.innerText = "";
    updateWordCount();
    saveDraft();
    setStatus("Cleared. Paste some text to get started.");
  });

  // ---------- Init ----------

  if (!supported) {
    setStatus("Sorry, your browser doesn't support the Web Speech API (speech synthesis).");
    [playBtn, pauseBtn, stopBtn, voiceSelect, rateRange, pitchRange, volumeRange].forEach(
      (el) => (el.disabled = true)
    );
  } else {
    restoreSettings();
    loadDraft();
    updateWordCount();
    resetPlaybackUI();
  }
})();
