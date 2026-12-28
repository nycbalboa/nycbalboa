// The languages in the top-right language menu, in menu order.
// code: used in links (?lang=es), in the saved choice, and as the name of the
//       translations file (src/i18n/<code>.json). English has no file.
// tag:  what the page tells browsers and screen readers it's written in.
// name: the language's own name, so people recognize it whatever is showing.
// locale: how dates and times are written.
export const LANGUAGES = [
  { code: 'en', tag: 'en', short: 'EN', name: 'English', locale: 'en-US' },
  { code: 'es', tag: 'es', short: 'ES', name: 'Español', locale: 'es-US' },
  { code: 'zh', tag: 'zh-Hans', short: '中文', name: '简体中文', locale: 'zh-CN' },
  { code: 'ja', tag: 'ja', short: '日本語', name: '日本語', locale: 'ja-JP' },
  { code: 'ko', tag: 'ko', short: '한국어', name: '한국어', locale: 'ko-KR' },
  { code: 'fr', tag: 'fr', short: 'FR', name: 'Français', locale: 'fr-FR' },
];

export const STORAGE_KEY = 'nycb_lang';
