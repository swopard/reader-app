(() => {
  // Where each section starts in the audio file, in seconds. These were
  // measured when the nine voiced sections were joined into one track, so
  // they must change together with audio/walking-with-the-five-elements.mp3.
  const SECTIONS = [
    { title: "Arriving", start: 0 },
    { title: "Nine breaths of release", start: 89.04 },
    { title: "Earth", start: 237.98 },
    { title: "Water", start: 426.34 },
    { title: "Fire", start: 623.42 },
    { title: "Air", start: 883.24 },
    { title: "Space", start: 1077.9 },
    { title: "All five together", start: 1341.07 },
    { title: "Closing", start: 1440.58 },
  ];
  const TRACK_TITLE = "Walking with the Five Elements";
  const STORAGE_KEY = "voice-reader:walk-position";
  // Voice Reader keeps the text it shows under this key (see app.js), so
  // putting the script there opens it in the reader.
  const READER_TEXT_KEY = "voice-reader:text";
  const TEXT_URL = "walking-with-the-five-elements.txt";
  const SAVE_EVERY_S = 5;
  // "Previous" this soon after a section starts goes back to the one before,
  // the way a music player treats its back button.
  const RESTART_GRACE_S = 3;
  const SKIP_S = 15;

  const audio = document.getElementById("audio");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const readerBtn = document.getElementById("readerBtn");
  const nowEl = document.getElementById("now");
  const statusEl = document.getElementById("status");
  const listItems = Array.from(document.querySelectorAll("#sections li"));
  const scriptSections = Array.from(document.querySelectorAll(".walk-section"));

  let currentIndex = -1;
  let lastSaved = -Infinity;

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function label(i) {
    return `${i + 1}. ${SECTIONS[i].title}`;
  }

  function sectionAt(time) {
    let index = 0;
    for (let i = 0; i < SECTIONS.length; i++) {
      if (time >= SECTIONS[i].start - 0.05) index = i;
    }
    return index;
  }

  // ---------- Saved position ----------

  function savePosition() {
    try {
      localStorage.setItem(STORAGE_KEY, String(audio.currentTime));
    } catch (e) {
      /* storage can be unavailable (private browsing); resuming is a convenience */
    }
  }

  function clearPosition() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  function savedPosition() {
    try {
      const value = parseFloat(localStorage.getItem(STORAGE_KEY));
      return Number.isFinite(value) ? value : 0;
    } catch (e) {
      return 0;
    }
  }

  // ---------- Playback ----------

  function seekTo(time) {
    const end = Number.isFinite(audio.duration) ? audio.duration : Infinity;
    audio.currentTime = Math.min(Math.max(0, time), end);
    // Called from a tap or a lock-screen button, so playing is allowed here.
    audio.play().catch(() => {});
  }

  function goToSection(i) {
    seekTo(SECTIONS[Math.min(Math.max(i, 0), SECTIONS.length - 1)].start);
  }

  function previousSection() {
    const i = sectionAt(audio.currentTime);
    const intoSection = audio.currentTime - SECTIONS[i].start;
    goToSection(intoSection > RESTART_GRACE_S ? i : i - 1);
  }

  function nextSection() {
    const i = sectionAt(audio.currentTime);
    if (i < SECTIONS.length - 1) goToSection(i + 1);
  }

  // ---------- Lock screen ----------

  const hasMediaSession = "mediaSession" in navigator;

  function setHandler(action, handler) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch (e) {
      /* the browser doesn't offer this action */
    }
  }

  function updateMetadata(i) {
    if (!hasMediaSession || typeof MediaMetadata === "undefined") return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: label(i),
      artist: TRACK_TITLE,
      album: "Subtle Body",
    });
  }

  function updatePositionState() {
    if (!hasMediaSession || !navigator.mediaSession.setPositionState) return;
    if (!Number.isFinite(audio.duration)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: audio.duration,
        playbackRate: audio.playbackRate,
        position: Math.min(audio.currentTime, audio.duration),
      });
    } catch (e) {
      /* ignore */
    }
  }

  if (hasMediaSession) {
    // Previous/next on the lock screen move between sections.
    setHandler("previoustrack", previousSection);
    setHandler("nexttrack", nextSection);
    setHandler("seekbackward", (d) => seekTo(audio.currentTime - ((d && d.seekOffset) || SKIP_S)));
    setHandler("seekforward", (d) => seekTo(audio.currentTime + ((d && d.seekOffset) || SKIP_S)));
  }

  // ---------- Showing where we are ----------

  function showSection(i, { scroll }) {
    if (i === currentIndex) return;
    currentIndex = i;
    listItems.forEach((li, k) => li.classList.toggle("is-current", k === i));
    scriptSections.forEach((el, k) => el.classList.toggle("is-current", k === i));
    nowEl.textContent = label(i);
    updateMetadata(i);
    // Only follow along while someone is looking at the page.
    if (scroll && document.visibilityState === "visible") {
      scriptSections[i].scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  audio.addEventListener("timeupdate", () => {
    showSection(sectionAt(audio.currentTime), { scroll: !audio.paused });
    if (Math.abs(audio.currentTime - lastSaved) >= SAVE_EVERY_S) {
      lastSaved = audio.currentTime;
      savePosition();
    }
  });

  audio.addEventListener("play", () => {
    resumeBtn.hidden = true;
    statusEl.textContent = "Playing. You can lock the phone and walk.";
    updatePositionState();
  });

  audio.addEventListener("pause", () => {
    if (audio.ended) return;
    savePosition();
    statusEl.textContent = `Paused at ${formatTime(audio.currentTime)}.`;
  });

  audio.addEventListener("ended", () => {
    clearPosition();
    statusEl.textContent = "Finished. Keep walking in silence for as long as you like.";
  });

  audio.addEventListener("seeked", updatePositionState);
  audio.addEventListener("loadedmetadata", updatePositionState);

  function showLoadError() {
    statusEl.textContent =
      "The audio couldn't be loaded. Check that audio/walking-with-the-five-elements.mp3 is in the app, or try again with a connection.";
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    resumeBtn.hidden = true;
  }

  audio.addEventListener("error", showLoadError);

  // ---------- Controls ----------

  prevBtn.addEventListener("click", previousSection);
  nextBtn.addEventListener("click", nextSection);

  document.querySelectorAll("[data-section]").forEach((el) => {
    el.addEventListener("click", () => goToSection(Number(el.dataset.section)));
  });

  readerBtn.addEventListener("click", async () => {
    try {
      const response = await fetch(TEXT_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      const existing = (localStorage.getItem(READER_TEXT_KEY) || "").trim();
      if (
        existing &&
        existing !== text.trim() &&
        !window.confirm("Replace the text that's open in Voice Reader with the walk?")
      ) {
        return;
      }
      localStorage.setItem(READER_TEXT_KEY, text);
      window.location.href = "index.html";
    } catch (e) {
      statusEl.textContent = "Couldn't open the text in Voice Reader. Try the download link instead.";
    }
  });

  // ---------- Init ----------

  const resumeAt = savedPosition();
  const lastStart = SECTIONS[SECTIONS.length - 1].start;
  if (resumeAt > 10 && resumeAt < lastStart + 120) {
    resumeBtn.textContent = `Resume at ${formatTime(resumeAt)} · ${label(sectionAt(resumeAt))}`;
    resumeBtn.hidden = false;
    resumeBtn.addEventListener("click", () => seekTo(resumeAt));
  }

  showSection(sectionAt(resumeAt > 10 ? resumeAt : 0), { scroll: false });

  // The audio element starts loading before this script runs, so a failed
  // load can be over before the "error" listener above exists.
  if (audio.error) showLoadError();
})();
