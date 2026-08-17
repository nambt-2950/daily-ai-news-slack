import { parseFeed } from './feedParser.js';
import { AI_KEYWORDS, NEWS_SOURCES, type NewsSource } from './sources.js';
import type { Article } from './types.js';

/**
 * Collects recent AI stories from every configured feed.
 *
 * This module is only responsible for gathering and shortlisting articles. It
 * does not summarise, translate, or format them.
 */

/** Per-feed network timeout. A slow feed must not stall the whole run. */
const FETCH_TIMEOUT_MS = 15_000;

/** Some feeds reject requests without a real User-Agent. */
const USER_AGENT =
  'daily-ai-news-slack/1.0 (+https://github.com/) Node.js RSS reader';

/** Cap per feed, so one prolific source cannot crowd out the others. */
const MAX_ARTICLES_PER_SOURCE = 12;

/** Upper bound on what is sent to Gemini, to keep the prompt small and cheap. */
const MAX_ARTICLES_TOTAL = 60;

export interface CollectOptions {
  /** How old an article may be and still count as news. */
  windowHours: number;
}

/** Downloads one feed and parses it. Returns [] when the source is unavailable. */
async function fetchSource(source: NewsSource): Promise<Article[]> {
  try {
    const response = await fetch(source.url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
    });

    if (!response.ok) {
      console.warn(`Skipping ${source.name}: HTTP ${response.status} ${response.statusText}`);
      return [];
    }

    const articles = parseFeed(await response.text(), source.name);

    if (articles.length === 0) {
      console.warn(`Skipping ${source.name}: no parsable items in feed`);
    }

    return articles;
  } catch (error) {
    console.warn(`Skipping ${source.name}:`, error instanceof Error ? error.message : error);
    return [];
  }
}

/** True when the text mentions any known AI topic. */
function mentionsAi(article: Article): boolean {
  // Padded so the ' ai ' keyword matches a standalone word rather than
  // "said", "chain", or "detail".
  const haystack = ` ${article.title} ${article.summary} `.toLowerCase();
  return AI_KEYWORDS.some((keyword) => haystack.includes(keyword));
}

/**
 * Reduces a URL to a comparison key so that tracking parameters and trailing
 * slashes do not hide a duplicate.
 */
function urlKey(link: string): string {
  try {
    const url = new URL(link);
    url.hash = '';
    url.search = '';
    url.protocol = 'https:';
    return `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return link.toLowerCase();
  }
}

/** Reduces a headline to a comparison key, ignoring punctuation and casing. */
function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Drops articles whose URL or headline was already seen, keeping the first. */
function dedupe(articles: Article[]): Article[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: Article[] = [];

  for (const article of articles) {
    const url = urlKey(article.link);
    const title = titleKey(article.title);

    if (seenUrls.has(url) || seenTitles.has(title)) {
      continue;
    }

    seenUrls.add(url);
    seenTitles.add(title);
    unique.push(article);
  }

  return unique;
}

/**
 * Fetches every source, then filters to recent, on-topic, unique stories.
 *
 * Sources are fetched concurrently and failures are tolerated individually, so
 * a dead feed only reduces coverage instead of failing the run.
 *
 * Articles with no publish date are kept: several first-party blogs omit it,
 * and the feed already lists newest first.
 *
 * @returns Recent articles, newest first.
 */
export async function collectRecentArticles({ windowHours }: CollectOptions): Promise<Article[]> {
  const cutoff = Date.now() - windowHours * 60 * 60 * 1000;

  const perSource = await Promise.all(
    NEWS_SOURCES.map(async (source) => {
      const articles = await fetchSource(source);

      const recent = articles
        .filter((article) => !article.publishedAt || article.publishedAt.getTime() >= cutoff)
        .filter((article) => !source.aiOnly || mentionsAi(article))
        .slice(0, MAX_ARTICLES_PER_SOURCE);

      console.log(`${source.name}: ${recent.length} recent article(s)`);
      return recent;
    }),
  );

  return dedupe(perSource.flat())
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, MAX_ARTICLES_TOTAL);
}
