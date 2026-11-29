/**
 * Strips internal dataset markers such as "(Demo)", "(Demo Coord)", "(Demo Vol)", "(Sample)", "(Seed)",
 * "[Demo]", "[Sample]", "[Seed]", "LIVE RECORD", or leading marker prefixes
 * and legacy role names from user-facing text & CSV exports
 * without mutating any persisted Firestore documents.
 */
export function cleanDisplayText(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/\bLIVE\s+RECORD\b(?:\s*[:\-–—·]\s*)?/gi, '')
    .replace(/\s*\(\s*(?:demo(?:\s+(?:coord(?:inates?)?|vol(?:unteer)?|cleaner|user|profile))?|sample(?:\s+(?:user|record|vol(?:unteer)?))?|demonstration|seed(?:ed)?(?:\s+(?:record|profile|user|data))?)\s*\)/gi, '')
    .replace(/\s*\[\s*(?:demo(?:\s+(?:coord(?:inates?)?|vol(?:unteer)?))?|sample(?:\s+(?:user|record|vol(?:unteer)?))?|demonstration|seed(?:ed)?)\s*\]/gi, '')
    .replace(/^(?:demo|sample|demonstration|seed(?:ed)?)\s*[:\-–—]\s*/i, '')
    .replace(/^(?:demo|sample|demonstration|seed(?:ed)?)\s+(?=[A-Za-z0-9\u0980-\u09FF])/i, '')
    .replace(/\bSuper\s+Admin\b/gi, 'Admin')
    .replace(/\bWaste\s+Manager\b/gi, 'Cleaner')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:·\-–—])/g, '$1')
    .replace(/^[:\-–—·\s]+/, '')
    .trim();
}
