// Runs the language menu (src/components/LanguageMenu.astro): remembers the
// choice, loads that language's words and keeps the page translated while its
// own scripts change things.
import { LANGUAGES, STORAGE_KEY } from './languages.js';
import { createTranslator } from './translate.js';

const FILES = {
  es: () => import('./es.json'),
  zh: () => import('./zh.json'),
  'zh-Hant': () => import('./zh-Hant.json'),
  ja: () => import('./ja.json'),
  ko: () => import('./ko.json'),
  fr: () => import('./fr.json'),
};

// Astro also bundles this script on the organizer and BPM pages, which omit the menu.
const menu = document.querySelector('[data-language-menu]');
if (menu) initLanguageMenu(menu);

function initLanguageMenu(menu) {
  const root = document.documentElement;
  const button = menu.querySelector('button');
  const list = menu.querySelector('ul');
  const apply = createTranslator(document);
  const byCode = (code) => LANGUAGES.find((language) => language.code === code);

  let current = byCode('en');
  let dictionary = {};

  const observer = new MutationObserver(() => refresh());
  function refresh() {
    observer.disconnect();
    const missing = import.meta.env.DEV ? new Set() : null;
    apply(current, dictionary, missing);
    if (missing?.size) console.info(`[languages] No ${current.name} yet for:`, [...missing]);
    if (current.code !== 'en') observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  const saved = () => {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
  };

  let latest = 0;
  async function show(language) {
    const turn = ++latest;
    try {
      const words = FILES[language.code] ? (await FILES[language.code]()).default : {};
      if (turn !== latest) return; // someone already picked another language
      current = language;
      dictionary = words;
    } catch (error) {
      console.error('Could not load that language', error);
      if (turn !== latest) return;
    }
    root.lang = current.tag;
    refresh();
    button.querySelector('[data-language-short]').textContent = current.short;
    button.setAttribute('aria-label', `${dictionary.Language ?? 'Language'}: ${current.name} (${current.short})`);
    list.querySelectorAll('a').forEach((link) => {
      if (link.dataset.code === current.code) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    root.classList.remove('language-loading');
  }

  const setOpen = (open) => {
    button.setAttribute('aria-expanded', String(open));
    list.hidden = !open;
  };
  const isOpen = () => !list.hidden;

  button.addEventListener('click', () => setOpen(!isOpen()));
  document.addEventListener('click', (event) => {
    if (isOpen() && !menu.contains(event.target)) setOpen(false);
  });
  menu.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) setOpen(false);
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      setOpen(false);
      button.focus();
    }
  });

  list.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const language = byCode(link.dataset.code);
    try { localStorage.setItem(STORAGE_KEY, language.code); } catch {}
    // Keep the language in the address, so a copied link opens the same way.
    const url = new URL(location.href);
    if (language.code === 'en') url.searchParams.delete('lang');
    else url.searchParams.set('lang', language.code);
    history.replaceState(history.state, '', url);
    setOpen(false);
    button.focus();
    show(language);
  });

  // The first language is worked out in the page's head (Layout.astro).
  const first = byCode(root.dataset.language);
  if (first && first.code !== 'en') show(first);

  // Coming back with the browser's Back button to a page left in another language.
  window.addEventListener('pageshow', (event) => {
    const language = event.persisted && byCode(saved());
    if (language && language !== current) show(language);
  });
}
