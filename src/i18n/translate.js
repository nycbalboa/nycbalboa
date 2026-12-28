// Turns the English page into another language in the browser, and back.
//
// English stays the only copy of the site's words (src/content, the templates,
// the classes sheet). A translations file maps each English sentence to its
// translation. A sentence that isn't in the file, because someone just changed
// the English, simply stays in English until it's translated again.
//
// How a sentence becomes a key:
//   Browse the <a href="/calendar">Calendar</a> by Jan 6.
//   → "Browse the <1>Calendar</1> by {1}."
// - <1>…</1> stands for the first link/bold/etc. inside the sentence. The
//   translation can move it, but must use every number exactly once. <1/> is
//   something with no words of its own (an icon, an arrow, an email address).
// - {1} stands for the first date, time, price or number, so changing a price
//   or a date never breaks a translation. Dates and times are rewritten the way
//   the language writes them. {1:pm} treats a bare "7:15" as an evening time.
// - Curly quotes count as straight ones, so keys always use ' and ".
// - A key ending in "…" ("Topic: …") covers that label followed by anything.
// Names that stay the same in every language are listed in unchanged.json.
import unchanged from './unchanged.json';

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'TEXTAREA', 'CODE', 'TEMPLATE']);
const INLINE = new Set(['A', 'ABBR', 'B', 'BR', 'BUTTON', 'EM', 'I', 'IMG', 'INPUT', 'SELECT', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'SVG', 'TIME', 'U']);
// Handled on their own, never as part of the sentence around them.
const APART = new Set(['BR', 'BUTTON', 'IMG', 'INPUT', 'SELECT', 'SVG']);
const ATTRIBUTES = ['aria-label', 'alt', 'title', 'placeholder'];
const LETTER = /\p{L}/u;
const EMAIL = /^\S+@\S+\.\S+$/;

const tagName = (el) => el.tagName.toUpperCase();
const isElement = (node) => node.nodeType === 1;
const isText = (node) => node.nodeType === 3;
const isOff = (el) => el.getAttribute('translate') === 'no';
const squash = (text) => text.replace(/\s+/g, ' ');
const straight = (text) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const same = new Set(unchanged);
const escapeText = (text) => text.replace(/[<{]/g, ' ');

// ---- Dates, times, prices and numbers -------------------------------------

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = '(?:Sun|Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?)(?:day)?';
const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const CLOCK = '\\d{1,2}(?::\\d{2})?';
const TOKEN = new RegExp(
  [
    `(?<date>\\b(?:${DAY}, )?${MONTH} \\d{1,2}(?:, \\d{4})?(?![\\w:]))`,
    `(?<month>\\b${MONTH} \\d{4}\\b)`,
    `(?<range>\\b${CLOCK}(?: ?[ap]m)?[–-]${CLOCK} ?[ap]m\\b)`,
    `(?<time>\\b${CLOCK} ?[ap]m\\b)`,
    `(?<number>\\$?\\d+(?:[.,:]\\d+)*(?![\\w]))`,
  ].join('|'),
  'gi'
);

function tokenize(source) {
  const tokens = [];
  // Leave the <1> markers alone: only look at the text between them.
  const key = source.split(/(<\/?\d+\/?>)/).map((part, i) =>
    i % 2 ? part : part.replace(TOKEN, (text, ...rest) => {
      const [offset, all, groups] = rest.slice(-3);
      // Part of a word ("BPM2"), not a number. (Checked here because Safari before
      // 16.4 can't look backwards in a pattern.)
      if (/[\w.]/.test(all.charAt(offset - 1))) return text;
      tokens.push({ type: Object.keys(groups).find((name) => groups[name] !== undefined), text });
      return `{${tokens.length}}`;
    })
  ).join('');
  return { key: straight(key), tokens };
}

const utc = (language, options) => new Intl.DateTimeFormat(language.locale, { timeZone: 'UTC', ...options });

function parseClock(text, half) {
  const [, hour, minute = '0', own] = text.match(/^(\d{1,2})(?::(\d{2}))? ?([ap]m)?$/i);
  const pm = (own || half).toLowerCase() === 'pm';
  return new Date(Date.UTC(2024, 0, 1, (Number(hour) % 12) + (pm ? 12 : 0), Number(minute)));
}

function formatDate(text, language) {
  const [, day, month, date, year] = text.match(/^(?:([a-z]+), )?([a-z]+) (\d{1,2})(?:, (\d{4}))?$/i);
  const monthIndex = MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  const long = month.length > 3 || (day && day.length > 3);
  const options = { month: long ? 'long' : 'short', day: 'numeric' };
  let when = new Date(Date.UTC(Number(year) || 2024, monthIndex, Number(date)));
  if (year) options.year = 'numeric';
  if (day) {
    options.weekday = long ? 'long' : 'short';
    const wanted = DAYS.indexOf(day.slice(0, 3).toLowerCase());
    // The page doesn't say the year; any year where that date is that weekday will do.
    for (let y = 2024; !year && when.getUTCDay() !== wanted && y < 2052; y++) when = new Date(Date.UTC(y, monthIndex, Number(date)));
  }
  return utc(language, options).format(when);
}

function formatClock(times, language) {
  // "7–8 p.m." where people use a 12-hour clock, "19:00–20:00" where they don't.
  const twelveHour = utc(language, { hour: 'numeric' }).resolvedOptions().hour12;
  const whole = times.every((time) => time.getUTCMinutes() === 0);
  const format = utc(language, twelveHour && whole ? { hour: 'numeric' } : { hour: 'numeric', minute: '2-digit' });
  if (times.length === 1) return format.format(times[0]);
  if (!twelveHour) return times.map((time) => format.format(time)).join(language.code === 'ja' ? '～' : '–');
  if (times[1] < times[0]) times[1] = new Date(times[1].getTime() + 86400000);
  // Past midnight, a formatted range would spell out both dates.
  if (times[1].getUTCDate() !== times[0].getUTCDate() || !format.formatRange) return times.map((time) => format.format(time)).join('–');
  return format.formatRange(times[0], times[1]);
}

function formatToken({ type, text }, language, hint) {
  if (language.code === 'en') return text;
  if (type === 'date') return formatDate(text, language);
  if (type === 'month') {
    const [name, year] = text.split(' ');
    return utc(language, { month: 'long', year: 'numeric' }).format(new Date(Date.UTC(Number(year), MONTHS.indexOf(name.slice(0, 3).toLowerCase()), 1)));
  }
  if (type === 'range') {
    const [start, end] = text.split(/[–-]/);
    const half = end.slice(-2);
    return formatClock([parseClock(start, half), parseClock(end, half)], language);
  }
  if (type === 'time' || hint) return formatClock([parseClock(text, hint || text.slice(-2))], language);
  return text;
}

const fillTokens = (template, tokens, language) =>
  template.replace(/\{(\d+)(?::([ap]m))?\}/g, (whole, n, hint) => (tokens[n - 1] ? formatToken(tokens[n - 1], language, hint) : whole));

// A calendar label on its own: "Dec", "Mon", "December".
function calendarWord(text, language) {
  const short = text.length === 3;
  if (new RegExp(`^${MONTH}$`).test(text)) {
    return utc(language, { month: short ? 'short' : 'long' }).format(new Date(Date.UTC(2024, MONTHS.indexOf(text.slice(0, 3).toLowerCase()), 1)));
  }
  if (new RegExp(`^${DAY}$`).test(text)) {
    return utc(language, { weekday: short ? 'short' : 'long' }).format(new Date(Date.UTC(2023, 0, 1 + DAYS.indexOf(text.slice(0, 3).toLowerCase()))));
  }
  return null;
}

// ---- Looking a sentence up -------------------------------------------------

// The translation of one piece of English, or null. `missing` collects keys
// that need translating.
function lookUp(source, dictionary, language, missing) {
  const { key, tokens } = tokenize(source);
  if (dictionary[key]) return fillTokens(dictionary[key], tokens, language);
  // Nothing but dates, numbers and punctuation.
  if (!LETTER.test(key)) {
    const text = fillTokens(key, tokens, language);
    return text.charAt(0).toLocaleUpperCase(language.tag) + text.slice(1); // "Diciembre de 2026"
  }
  const word = calendarWord(key, language);
  if (word) return word;
  // "<event title>, <date>, <time>" (labels of the events on the calendar).
  const titled = key.match(/^(.+?)((?:, \{\d+\})+(?: – \{\d+\})?)$/);
  if (titled) {
    const title = dictionary[titled[1]] ?? titled[1];
    return fillTokens(title + titled[2], tokens, language);
  }
  // "Topic: Lollies", "Hosts: Jen & Shawn", "Time: 8–10pm"
  const labelled = source.match(/^([^:<]+): (.+)$/);
  const label = labelled && dictionary[`${labelled[1]}: …`];
  if (label) return label.replace('…', () => lookUp(labelled[2], dictionary, language, null) ?? labelled[2]);
  if (same.has(key)) return source;
  missing?.add(key);
  return null;
}

// ---- Reading and writing sentences on the page ------------------------------

const hasOwnWords = (el) => [...el.childNodes].some((node) => isText(node) && LETTER.test(node.data));
const isInline = (el) => [...el.children].every((child) => INLINE.has(tagName(child)) && (APART.has(tagName(child)) || isInline(child)));

function hasWords(el) {
  if (isOff(el) || APART.has(tagName(el)) || SKIP.has(tagName(el))) return false;
  if (EMAIL.test(el.textContent.trim())) return false;
  return [...el.childNodes].some((node) => (isText(node) ? /[\p{L}\d]/u.test(node.data) : isElement(node) && hasWords(node)));
}

// The sentence with its links etc. numbered, plus those elements in order.
function read(root) {
  const parts = [];
  const visit = (el) => {
    let text = '';
    for (const node of el.childNodes) {
      if (isText(node)) text += escapeText(squash(node.data));
      else if (isElement(node)) {
        const n = parts.push(node);
        text += hasWords(node) ? `<${n}>${visit(node)}</${n}>` : `<${n}/>`;
      }
    }
    return text;
  };
  const raw = squash(visit(root));
  const text = raw.trim();
  return { text, parts, before: raw.slice(0, raw.indexOf(text)), after: raw.slice(raw.indexOf(text) + text.length) };
}

// Puts a sentence back on the page, reusing its own links, buttons and so on.
function write(root, text, { parts, before, after }) {
  const used = new Set();
  const stack = [{ el: root, nodes: [before] }];
  for (const piece of text.split(/(<\/?\d+\/?>)/)) {
    const marker = piece.match(/^<(\/?)(\d+)(\/?)>$/);
    const top = stack[stack.length - 1];
    if (!marker) {
      if (piece) top.nodes.push(piece);
    } else if (marker[1]) {
      if (stack.length > 1) {
        stack.pop();
        top.el.replaceChildren(...top.nodes);
      }
    } else {
      const el = parts[marker[2] - 1];
      if (!el || used.has(el)) continue;
      used.add(el);
      top.nodes.push(el);
      if (!marker[3]) stack.push({ el, nodes: [] });
    }
  }
  root.replaceChildren(...stack[0].nodes, after);
}

const splitPieces = (text) => text.split(/(<\/?\d+\/?>)/);

export function createTranslator(document) {
  const sentences = new WeakMap(); // element → { source, shown }
  const loose = new WeakMap(); // text next to a list, say → { source, shown }
  const attributes = new WeakMap(); // element → { name: { source, shown } }
  let reverse = new Map(); // translation → English, for text the page's own scripts put back

  const toEnglish = (text) =>
    splitPieces(text).map((piece, i) => {
      if (i % 2) return piece;
      const words = piece.trim();
      return reverse.has(words) ? piece.replace(words, () => reverse.get(words)) : piece;
    }).join('');

  function translate(source, dictionary, language, missing) {
    if (language.code === 'en') return source;
    const misses = new Set();
    const whole = lookUp(source, dictionary, language, misses);
    if (whole !== null) return whole;
    // Not known as one sentence: use its parts, but only if every part is known,
    // so nobody gets a sentence that's half in one language.
    const pieces = splitPieces(source);
    if (pieces.length > 1) {
      const done = pieces.map((piece, i) => {
        const words = piece.trim();
        if (i % 2 || !LETTER.test(words)) return piece;
        const found = lookUp(words, dictionary, language, null);
        return found === null ? null : piece.replace(words, () => found);
      });
      if (!done.includes(null)) return done.join('');
    }
    misses.forEach((key) => missing?.add(key));
    return null;
  }

  function doSentence(el, dictionary, language, missing) {
    const now = read(el);
    const known = sentences.get(el);
    const source = known && known.shown === now.text ? known.source : toEnglish(now.text);
    // The parts were numbered in the order they appear now; number them as in English.
    const english = known && known.shown === now.text ? { ...now, parts: known.parts } : now;
    const translated = translate(source, dictionary, language, missing);
    const text = translated ?? source;
    if (text !== now.text) write(el, text, english);
    if (language.code !== 'en' && translated === null) {
      if (!el.hasAttribute('lang')) {
        el.setAttribute('lang', 'en');
        el.dataset.leftInEnglish = '';
      }
    } else if (el.dataset.leftInEnglish !== undefined) {
      el.removeAttribute('lang');
      delete el.dataset.leftInEnglish;
    }
    sentences.set(el, { source, shown: read(el).text, parts: english.parts });
  }

  // "Bal Crash!" in a list item that also holds a list of its own.
  function doLooseText(node, dictionary, language, missing) {
    const now = node.data.trim();
    const known = loose.get(node);
    if (!LETTER.test(now) && !known) return;
    const source = known?.shown === now ? known.source : now;
    const shown = translate(squash(source), dictionary, language, missing) ?? source;
    if (shown !== now) node.data = node.data.replace(now, () => shown);
    loose.set(node, { source, shown });
  }

  function doAttributes(el, dictionary, language, missing) {
    for (const name of ATTRIBUTES) {
      const now = el.getAttribute(name);
      if (!now || !LETTER.test(now)) continue;
      const known = attributes.get(el) ?? {};
      const source = known[name]?.shown === now ? known[name].source : now;
      const shown = (language.code === 'en' ? source : translate(squash(source), dictionary, language, missing)) ?? source;
      if (shown !== now) el.setAttribute(name, shown);
      known[name] = { source, shown };
      attributes.set(el, known);
    }
  }

  function walk(el, ...args) {
    if (SKIP.has(tagName(el)) && tagName(el) !== 'IFRAME') return;
    if (isOff(el)) return;
    doAttributes(el, ...args);
    if (tagName(el) === 'SVG' || tagName(el) === 'IFRAME') return;
    // Once a sentence, always a sentence: "7–8pm" has no letters left as "19:00–20:00".
    if ((hasOwnWords(el) || sentences.has(el)) && isInline(el)) {
      if (EMAIL.test(el.textContent.trim())) return;
      doSentence(el, ...args);
      // Buttons and menus inside the sentence are translated on their own.
      el.querySelectorAll('*').forEach((child) => {
        if (child.closest('[translate="no"]')) return;
        doAttributes(child, ...args);
        if (tagName(child) === 'BUTTON' || tagName(child) === 'SELECT') walk(child, ...args);
      });
      return;
    }
    if (!isInline(el)) [...el.childNodes].filter(isText).forEach((node) => doLooseText(node, ...args));
    for (const child of [...el.children]) walk(child, ...args);
  }

  let englishTitle = null;
  function doTitle(dictionary, language, missing) {
    englishTitle ??= document.title;
    const [, name, site = ''] = englishTitle.match(/^(.*?)((?: [—|] NYC Balboa)?)$/);
    document.title = name === 'NYC Balboa' ? englishTitle : (translate(name, dictionary, language, missing) ?? name) + site;
  }

  return function apply(language, dictionary = {}, missing = null) {
    walk(document.body, dictionary, language, missing);
    doTitle(dictionary, language, missing);
    reverse = new Map(Object.entries(dictionary).filter(([key]) => !/[<{]/.test(key)).map(([key, value]) => [value, key]));
  };
}
