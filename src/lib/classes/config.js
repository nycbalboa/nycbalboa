// Settings for the beginner classes feature (/classes, the homepage class card,
// and the "Classes" button in the header).

// The live "NYC Balboa Website Database" Google Sheet. Not secret: only the
// calendar-sync service account (and organizers) can open it.
export const LIVE_CLASSES_SHEET_ID = '1SxGUNjWTfXa_7cGr3zJkTCGtM9YzH0YaCGfet15gLgM';

// Cloudflare preview builds (any branch except main) run with SITE_ENV=preview
// and their own settings from the "previews" block of wrangler.jsonc. They must
// never touch real registrations, so they read and write a separate test sheet
// (CLASSES_SHEET_ID in that block) and refuse to run against the live one.
export function isPreview(env) {
  return env?.SITE_ENV === 'preview';
}

export function classesSheetId(env) {
  if (!isPreview(env)) return LIVE_CLASSES_SHEET_ID;
  const id = String(env.CLASSES_SHEET_ID || '').trim();
  if (!id || id === LIVE_CLASSES_SHEET_ID) {
    throw new Error('This preview has no test sheet: set CLASSES_SHEET_ID in the "previews" block of wrangler.jsonc');
  }
  return id;
}

export const TIME_ZONE = 'America/New_York';

export const ROLES = ['Lead', 'Follow'];
export const RATES = ['Student', 'Regular'];

// The one published contact address (Cloudflare Email Routing → the instructors'
// Google Group). Every Contact link on the site is a mailto to it.
export const CONTACT_EMAIL = 'hello@nycbalboa.com';
export const CONTACT_HREF = `mailto:${CONTACT_EMAIL}`;

// Gets a blind copy of every welcome email, so organizers see each
// registration without checking the roster.
// Preview builds send no copy, so test sign-ups don't land in hello@.
export const WELCOME_BCC_EMAIL = CONTACT_EMAIL;

// The class waiver at /waiver (words in src/content/waiver.md). Change this
// date whenever the waiver's wording changes, so the Registrations sheet
// (column T) shows which version each person agreed to.
export const WAIVER_VERSION = '2026-12-08';

// Remembers on this device that someone joined the announcements list, so
// /classes says "You're on our email list" instead of showing the box again.
export const LIST_COOKIE = 'nycb_list';
