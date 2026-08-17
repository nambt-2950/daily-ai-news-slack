/**
 * Runtime configuration, read once from the environment.
 *
 * Every value has a working default so the app runs with only the two secrets
 * configured. Secrets themselves are read by the modules that use them and are
 * never stored or logged here.
 */

/** Reads a positive integer env var, falling back when unset or invalid. */
function readPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    console.warn(`Ignoring invalid ${name}="${raw}", using ${fallback}.`);
    return fallback;
  }

  return value;
}

export const config = {
  /** How far back a story may have been published to still count as news. */
  windowHours: readPositiveInt('NEWS_WINDOW_HOURS', 24),

  /** How many stories the digest should contain. */
  maxItems: readPositiveInt('NEWS_MAX_ITEMS', 8),

  /** Model used to write the digest. */
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash',

  /** Time zone used for every date shown to the reader. */
  timeZone: process.env.TIME_ZONE?.trim() || 'Asia/Ho_Chi_Minh',
} as const;
