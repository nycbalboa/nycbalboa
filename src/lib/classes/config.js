// Settings for the beginner classes feature (/classes, the homepage class card,
// and the "Classes" button in the header).

// "NYC Balboa Beginner Classes" Google Sheet. Not secret: only the calendar-sync
// service account (and organizers) can open it.
export const CLASSES_SHEET_ID = '1SxGUNjWTfXa_7cGr3zJkTCGtM9YzH0YaCGfet15gLgM';

export const TIME_ZONE = 'America/New_York';

export const ROLES = ['Lead', 'Follow'];
export const RATES = ['Student', 'Regular'];

// The one published contact address (Cloudflare Email Routing → the instructors'
// Google Group). Every Contact link on the site is a mailto to it.
export const CONTACT_EMAIL = 'hello@nycbalboa.com';
export const CONTACT_HREF = `mailto:${CONTACT_EMAIL}`;

// Gets a short "New registration" email for every paid online registration, so
// organizers don't have to keep checking the roster. Not shown on the site.
export const REGISTRATION_ALERT_EMAIL = 'info@nycbalboa.com';

// The class waiver at /waiver (words in src/content/waiver.md). Change this
// date whenever the waiver's wording changes, so the Registrations sheet
// (column T) shows which version each person agreed to.
export const WAIVER_VERSION = '2026-12-08';

// Remembers on this device that someone joined the announcements list, so
// /classes says "You're on our email list" instead of showing the box again.
export const LIST_COOKIE = 'nycb_list';
