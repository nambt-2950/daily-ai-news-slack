import type { Article } from './types.js';

/**
 * A minimal RSS 2.0 / Atom / RDF feed parser.
 *
 * This module is only responsible for turning feed XML into `Article` objects.
 * It performs no network access and knows nothing about which feeds exist.
 *
 * News feeds are shallow, well-formed-enough documents, so a targeted
 * extractor keeps the project dependency-free. Anything it cannot understand
 * is skipped rather than throwing, because one malformed item must not cost us
 * the whole feed.
 */

/** Longest excerpt we keep. Enough context for Gemini, short enough to stay cheap. */
const MAX_SUMMARY_LENGTH = 400;

/**
 * Decodes XML/HTML character entities.
 *
 * `&amp;` is handled last so that double-encoded input such as `&amp;lt;`
 * resolves to `&lt;` rather than to a literal `<`.
 */
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Unwraps `<![CDATA[ ... ]]>`, which feeds use to embed HTML verbatim. */
function stripCdata(text: string): string {
  const match = text.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return match ? match[1] : text;
}

/**
 * Turns feed HTML into a single line of readable plain text.
 *
 * Tags are stripped twice, before and after decoding: many feeds ship their
 * excerpt entity-encoded (`&lt;p&gt;`), so the first pass cannot see those tags
 * and decoding would otherwise expose raw markup.
 */
function toPlainText(raw: string): string {
  const withoutTags = stripCdata(raw).replace(/<[^>]*>/g, ' ');

  return decodeEntities(withoutTags)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Returns the inner XML of the first `<tag>` in `xml`, or null. */
function readTag(xml: string, tag: string): string | null {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const match = xml.match(pattern);
  return match ? match[1] : null;
}

/** Returns the inner XML of every `<tag>` block in `xml`. */
function readBlocks(xml: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi');
  return [...xml.matchAll(pattern)].map((match) => match[1]);
}

/** Returns the first tag from `tags` that is present and non-empty. */
function readFirstTag(xml: string, tags: string[]): string | null {
  for (const tag of tags) {
    const value = readTag(xml, tag);
    if (value && value.trim()) {
      return value;
    }
  }
  return null;
}

/**
 * Extracts the story URL.
 *
 * RSS puts it in the element body (`<link>https://…</link>`), while Atom puts
 * it in an attribute (`<link rel="alternate" href="https://…"/>`) and may list
 * several links per entry.
 */
function readLink(itemXml: string): string | null {
  const inline = readTag(itemXml, 'link');
  if (inline) {
    const text = toPlainText(inline);
    if (text.startsWith('http')) {
      return text;
    }
  }

  const candidates = [...itemXml.matchAll(/<link\b([^>]*)\/?>/gi)].map((match) => match[1]);

  for (const attributes of candidates) {
    const rel = attributes.match(/\brel\s*=\s*["']([^"']*)["']/i)?.[1]?.toLowerCase();
    // Skip self/replies/enclosure links; only the article itself is wanted.
    if (rel && rel !== 'alternate') {
      continue;
    }

    const href = attributes.match(/\bhref\s*=\s*["']([^"']*)["']/i)?.[1];
    if (href?.startsWith('http')) {
      return decodeEntities(href);
    }
  }

  // Last resort: some feeds only expose the URL as the item's globally unique id.
  const guid = readTag(itemXml, 'guid');
  const guidText = guid ? toPlainText(guid) : '';
  return guidText.startsWith('http') ? guidText : null;
}

/** Parses a feed date, returning null when it is missing or unparseable. */
function readPublishedAt(itemXml: string): Date | null {
  const raw = readFirstTag(itemXml, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
  if (!raw) {
    return null;
  }

  const parsed = new Date(toPlainText(raw));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Builds one article from an `<item>` / `<entry>` block, or null if unusable. */
function parseItem(itemXml: string, sourceName: string): Article | null {
  const rawTitle = readTag(itemXml, 'title');
  const title = rawTitle ? toPlainText(rawTitle) : '';
  const link = readLink(itemXml);

  // Without a headline or a URL the story is not worth showing.
  if (!title || !link) {
    return null;
  }

  // `description`/`summary` first: they are written as excerpts, whereas
  // `content:encoded` is the full article body and mostly boilerplate markup.
  const rawSummary = readFirstTag(itemXml, [
    'description',
    'summary',
    'content:encoded',
    'content',
  ]);
  const summary = rawSummary ? toPlainText(rawSummary).slice(0, MAX_SUMMARY_LENGTH) : '';

  return {
    title,
    link,
    source: sourceName,
    publishedAt: readPublishedAt(itemXml),
    summary,
  };
}

/**
 * Parses feed XML into articles.
 *
 * @param xml Raw feed document.
 * @param sourceName Display name attributed to every article in the feed.
 * @returns The articles that could be parsed; an empty array for an
 *   unrecognised document.
 */
export function parseFeed(xml: string, sourceName: string): Article[] {
  // RSS/RDF use <item>, Atom uses <entry>. A feed only ever uses one of them.
  const blocks = [...readBlocks(xml, 'item'), ...readBlocks(xml, 'entry')];

  return blocks
    .map((block) => parseItem(block, sourceName))
    .filter((article): article is Article => article !== null);
}
