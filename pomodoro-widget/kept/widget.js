const M = Modifier, P = ColorProvider;
const DUR = { focus: 25, short: 5, long: 15 }, EVERY = 4;
const NAME = { focus: "Focus", short: "Short break", long: "Long break" };
const K = { ground: P("#1B2331", "#121821"), ink: P("#ECE6DC", "#ECE6DC"), soft: P("#B4B8CC", "#A9ADC0"), box: P("#2A3449", "#232B3B"), line: P("#5E6883", "#525B73"), accent: P("#FF6A5A", "#FF6A5A"), onAccent: P("#1B2331", "#121821"), track: P("#3A4560", "#2E374C") };
const SUN = "#EF4B3C", STRIPE = "#A81F35", LILAC = "#C9CCE3", YEL = "#F1DE3F", PINK = "#E8607F", LOW = "#151B27", CLOUD = "#7A4A5E";

// from start.js and parts.js, as they are
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const label = (K, text, icon, m = M) => Row(m, { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, icon ? Icon(icon, M.size(20), { tint: K.ink }) : null, say(text, 15, FontWeight.Normal, K.soft));
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '⹿' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));

const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
const nextMode = s => s.mode !== "focus" ? "focus" : (s.cycle + 1) % EVERY === 0 ? "long" : "short";
function advance(ctx, start) {
  const s = ctx.state, done = s.end > 0 && s.end <= ctx.now;
  if (done && s.mode === "focus") {
    const today = dayOf(ctx.now, ctx.timeZone);
    s.log[today] = (s.log[today] ?? 0) + 1;
    for (const k of Object.keys(s.log)) if (+k < today - 30) delete s.log[k];
    s.cycle++;
    s.mode = s.cycle % EVERY === 0 ? "long" : "short";
  } else s.mode = s.mode === "focus" ? "short" : "focus";
  s.end = start ? ctx.now + DUR[s.mode] * 60000 : 0; s.left = null;
}

// The scene: a pale block on the horizon, the striped sun sinking behind the line as time is used (rising in a break).
// w, h: about the room it gets, so the sky takes the height and the sun travels all of it.
function scene(p, mode, w, h) {
  const k = mode === "focus" ? p : 1 - p, V = Math.min(320, Math.max(56, 120 * h / Math.max(w, 1))), hz = V - 30, r = 14, cy = r + 4 + k * (hz - 4);
  return Canvas(M.size(Math.max(w, 1), Math.max(h, 1)), { viewport: [120, V] }, d => {
    if (V > 100) for (const [x, y, c] of [[6, 0.22, 1], [78, 0.42, 0.8]]) for (const [dx, dy, cr] of [[0, 0, 7], [9, -4, 8], [18, 0, 6], [26, 2, 4]]) d.drawCircle({ color: Color(CLOUD), radius: cr * c, center: Offset(x + dx * c, (hz - 40) * y + dy * c + 10) });
    if (V > 100) for (const [x, y] of [[8, 0.22], [80, 0.42]]) d.drawRoundRect({ color: Color(CLOUD), topLeft: Offset(x - 8, (hz - 40) * y + 14), size: Size(40, 4), cornerRadius: CornerRadius(2) });
    d.drawRect({ color: Color(LILAC), topLeft: Offset(42, hz - 30), size: Size(36, 30) });
    d.drawCircle({ color: Color(SUN), radius: r, center: Offset(60, cy) });
    for (let y = cy - r + 4; y < cy + r; y += 5) { const half = Math.sqrt(Math.max(0, r * r - (y + 0.8 - cy) ** 2)); if (half > 1) d.drawRect({ color: Color(STRIPE), topLeft: Offset(60 - half, y), size: Size(2 * half, 1.6) }); }
    d.drawRect({ color: Color(LOW), topLeft: Offset(0, hz), size: Size(120, 30) });
    d.drawPath({ path: Path(`M54 ${hz + 1} L66 ${hz + 1} L96 ${V} L24 ${V} Z`), color: Color(PINK) });
    const gw = 6 + 40 * (1 - k);
    d.drawRoundRect({ color: Color(YEL), topLeft: Offset(60 - gw / 2, hz - 1), size: Size(gw, 4), cornerRadius: CornerRadius(2) });
    d.drawRect({ color: Color(YEL), topLeft: Offset(0, hz - 0.5), size: Size(120, 1) });
  });
}

widget = {
  initialState: { mode: "focus", end: 0, left: null, cycle: 0, log: {} },
  refreshMinutes: 60,
  leftOut: { small: ["skip"] },
  actions: {
    go(ctx) {
      const s = ctx.state;
      if (s.end > ctx.now) { s.left = s.end - ctx.now; s.end = 0; }
      else if (s.end > 0) advance(ctx, true);
      else { s.end = ctx.now + (s.left ?? DUR[s.mode] * 60000); s.left = null; }
    },
    reset(ctx) { ctx.state.end = 0; ctx.state.left = null; },
    skip(ctx) { advance(ctx, false); },
  },
  timeline(ctx) {
    const s = ctx.state, left = s.end - ctx.now;
    if (!(left > 0)) return [];
    const n = Math.min(15, Math.max(1, Math.ceil(left / 120000)));
    return daysFrom(1, n).map(i => ({ at: ctx.now + Math.round(left * i / n), state: {} }));
  },
  render(ctx) {
    const s = ctx.state, W = ctx.width, H = ctx.height, E = edge(ctx), dur = DUR[s.mode] * 60000;
    const running = s.end > ctx.now, done = s.end > 0 && !running, paused = !s.end && s.left != null;
    const p = running ? 1 - (s.end - ctx.now) / dur : done ? 1 : paused ? 1 - s.left / dur : 0;
    const today = dayOf(ctx.now, ctx.timeZone), n = s.log[today] ?? 0;
    const flat = H < 160, small = ctx.size === "small", wide = ctx.size === "wide", large = ctx.size === "large";
    const nextName = NAME[nextMode(s)];
    const goIcon = running ? "pauseFilled" : "playFilled", goSays = running ? "Pause" : done ? "Start " + nextName.toLowerCase() : paused ? "Resume" : "Start";
    const go = disc(goIcon, goSays, action("go"), K.accent, K.onAccent);
    const reset = disc("arrowCounterClockwise", "Reset", action("reset"), K.box, K.ink, M, 40, running || paused);
    const skip = disc("fastforward", "Skip to " + nextName.toLowerCase(), action("skip"), K.box, K.ink);
    const value = done ? "Time's up" : fmt(running ? s.end - ctx.now : paused ? s.left : dur);
    const room = flat ? W * 0.4 : wide ? W * 0.5 - E : W - 2 * E;
    const size = heroSize(done ? value : "00:00", room, small || flat ? 34 : 48);
    const time = running ? Chronometer({ base: s.end, countDown: true, fontSize: size, fontWeight: FontWeight.Bold, color: K.ink, fontFamily: FontFamily.Default })
      : say(value, size, FontWeight.Bold, K.ink, M, { fontFeatureSettings: "tnum" });
    const narrow = W < 200, title = narrow && s.mode !== "focus" ? "Break" : NAME[s.mode];
    const state = done ? (narrow ? "Next: " + (nextMode(s) === "focus" ? "focus" : "break") : "Next: " + nextName.toLowerCase()) : running ? "left" : paused ? "Paused" : "Ready";
    const meta = say(narrow ? state : state + " · " + n + " today", 13, FontWeight.Normal, K.soft);
    const bar = LinearProgressIndicator(M.fillMaxWidth().height(4), { color: Color(YEL), trackColor: K.track, ...(running ? { during: [s.end - dur, s.end] } : { progress: p }) });
    const root = child => Surface({ color: K.ground, contentColor: K.ink }, child);

    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E }), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(8) },
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, label(K, title), time), reset, skip, go));

    const IW = W - 2 * E, IH = H - 2 * E, timeH = Math.ceil(size * 1.2);
    const head = Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically }, label(K, title, null, M.weight(1)), go);
    if (small) {
      const sh = IH - 18 - timeH - 40 - 18;
      return root(Column(M.fillMaxSize().padding(E), { verticalArrangement: Arrangement.spacedBy(6) },
        label(K, title), time, sh >= 36 ? scene(p, s.mode, IW, sh) : Spacer(M.weight(1)),
        Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(8) }, reset, Spacer(M.weight(1)), go)));
    }
    const round = "Round " + (s.cycle % EVERY + (done && s.mode === "focus" ? 0 : 1)) + " of " + EVERY;
    const controls = Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(8) },
      reset, skip, Spacer(M.weight(1)), IW >= 190 ? say(round, 13, FontWeight.Normal, K.soft) : null);
    if (wide) {
      const cw = Math.floor((IW - 12) / 2), sh = IH - 48 - 48;
      return root(Column(M.fillMaxSize().padding(E), { verticalArrangement: Arrangement.spacedBy(8) },
        Row(M.weight(1).fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(12) },
          Column(M.weight(1).fillMaxHeight(), label(K, title), Spacer(M.weight(1)), time, meta),
          Column(M.weight(1).fillMaxHeight(), { horizontalAlignment: Alignment.End, verticalArrangement: Arrangement.spacedBy(8) }, go, sh >= 30 ? scene(p, s.mode, cw, sh) : null)),
        controls));
    }

    // Tall and large: the head, the hero, the scene taking the height, then the controls. Large from 480 high adds the week.
    const week = large && H >= 480 ? (() => {
      const days = daysFrom(today - 6, 7), top = Math.max(4, ...days.map(d => s.log[d] ?? 0));
      return Column(M.fillMaxWidth(), { verticalArrangement: Arrangement.spacedBy(6) },
        say("Focus sessions this week", 13, FontWeight.Normal, K.soft),
        Row(M.fillMaxWidth().height(44), { verticalAlignment: Alignment.Bottom, horizontalArrangement: Arrangement.spacedBy(8) },
          days.map(d => Box(M.weight(1).height(Math.max(6, 44 * (s.log[d] ?? 0) / top)).background(d === today || s.log[d] ? K.accent : K.track, RoundedCornerShape(3))))),
        Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(8) }, days.map(d => say(sayDay(d, ctx.locale, { weekday: "narrow" }), 13, FontWeight.Normal, d === today ? K.ink : K.soft, M.weight(1), { textAlign: TextAlign.Center }))));
    })() : null;
    return root(Column(M.fillMaxSize().padding(E), { verticalArrangement: Arrangement.spacedBy(8) },
      head, time, meta, scene(p, s.mode, IW, IH - 40 - timeH - 16 - 4 - 40 - (week ? 103 : 0) - 8 * (week ? 6 : 5) - 4), bar, week, controls));
  },
};
