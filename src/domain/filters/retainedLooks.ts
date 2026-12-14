/**
 * Previous immutable looks kept for saved camera settings, recipes and photo recovery.
 * Keyed by the source seed SHA-256 of the catalog that still holds that exact version.
 */
export const RETAINED_CATALOGS: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  'c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6': Object.freeze({
    'retro-travel': '0.3.0-draft',
    'portrait-clear': '0.2.0-draft',
    'food-cafe': '0.2.0-draft',
  }),
  'c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969': Object.freeze({
    'light-afternoon': '0.2.0-draft',
    'light-milk': '0.3.0-draft',
    'light-spring': '0.3.0-draft',
    'time-summer': '0.3.0-draft',
    'time-diary': '0.2.0-draft',
    'time-night': '0.2.0-draft',
    'scene-dawn': '0.1.0-draft',
    'scene-rain': '0.2.0-draft',
    'scene-ending': '0.2.0-draft',
    'retro-rose': '0.3.0-draft',
    'retro-travel': '0.4.0-draft',
    'portrait-clear': '0.3.0-draft',
    'portrait-peach': '0.2.0-draft',
    'food-table': '0.2.0-draft',
    'food-cafe': '0.3.0-draft',
  }),
  'c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6': Object.freeze({
    'scene-noir': '0.1.0-draft',
  }),
});

/** Source seed of the retained catalog holding this exact look, or undefined for current/unknown looks. */
export function retainedCatalog(filterId: string, lookVersion: string): string | undefined {
  for (const seed of Object.keys(RETAINED_CATALOGS)) {
    const looks = RETAINED_CATALOGS[seed];
    if (looks && Object.prototype.hasOwnProperty.call(looks, filterId) && looks[filterId] === lookVersion) return seed;
  }
  return undefined;
}

export function isRetainedLook(filterId: string, lookVersion: string): boolean {
  return retainedCatalog(filterId, lookVersion) !== undefined;
}
