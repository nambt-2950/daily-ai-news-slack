/**
 * A single news story collected from a feed.
 *
 * This is the only shape the rest of the app knows about, so the feed format
 * (RSS 2.0, Atom, RDF) never leaks past the parser.
 */
export interface Article {
  /** Headline, as published by the source. */
  title: string;
  /** Canonical URL of the story. */
  link: string;
  /** Human-readable source name, e.g. "TechCrunch AI". */
  source: string;
  /** Publish time, or null when the feed omits/garbles it. */
  publishedAt: Date | null;
  /** Plain-text excerpt, already stripped of HTML. May be empty. */
  summary: string;
}
