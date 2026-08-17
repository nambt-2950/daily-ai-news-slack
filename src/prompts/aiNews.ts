import type { Article } from '../news/types.js';

/**
 * Builds the prompt used to turn collected articles into the daily digest.
 *
 * This module is only responsible for describing WHAT Gemini should produce.
 * It must not know anything about how the Gemini API, the feeds, or Slack work.
 */

export interface DigestPromptOptions {
  /** Articles Gemini may write about. It must not use anything else. */
  articles: Article[];
  /** How many stories the digest should contain. */
  maxItems: number;
  /** Age of the oldest article in the list, stated to the model for context. */
  windowHours: number;
  /** Time zone used for the dates shown in the prompt. */
  timeZone: string;
}

/** Formats a publish time for the article list, e.g. "17/08 14:05". */
function formatTime(date: Date | null, timeZone: string): string {
  if (!date) {
    return 'unknown time';
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Formats today's date for the digest header, e.g. "17/08/2026". */
function formatToday(timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
}

/** Renders the candidate articles as a numbered, easy-to-reference list. */
function renderArticles(articles: Article[], timeZone: string): string {
  return articles
    .map((article, index) => {
      const lines = [
        `[${index + 1}] ${article.source} — ${formatTime(article.publishedAt, timeZone)}`,
        `TITLE: ${article.title}`,
        `LINK: ${article.link}`,
      ];

      if (article.summary) {
        lines.push(`EXCERPT: ${article.summary}`);
      }

      return lines.join('\n');
    })
    .join('\n\n');
}

/**
 * Builds the digest prompt from the day's candidate articles.
 *
 * The instructions are deliberately strict about sourcing: the model selects
 * and summarises, but every fact and every URL must come from the list below,
 * because a fabricated headline or link would be indistinguishable from a real
 * one once it reaches Slack.
 */
export function buildAiNewsPrompt({
  articles,
  maxItems,
  windowHours,
  timeZone,
}: DigestPromptOptions): string {
  return `You are a senior AI industry analyst writing a daily AI news digest in
Vietnamese for a team of Vietnamese software engineers.

Below is every article collected from trusted AI news feeds in the last
${windowHours} hours.

=== ARTICLES ===
${renderArticles(articles, timeZone)}
=== END ARTICLES ===

Your task:
1. Select the ${maxItems} most important and interesting stories from the list.
   Prioritise: new model or product releases, major research breakthroughs,
   important open-source releases, developer tooling, funding and acquisitions
   that reshape the market, and AI regulation. Deprioritise pure opinion pieces,
   thin rumours, and marketing fluff.
2. When several articles cover the same story, merge them into one item and
   link to the most substantial source.
3. Write each item in Vietnamese, aimed at engineers who want the practical
   takeaway quickly.

SOURCING RULES (critical):
- Use ONLY the articles listed above. Never add a story that is not in the list.
- Never invent facts, numbers, quotes, dates, or product names. If the excerpt
  is thin, write less rather than guessing.
- Copy every LINK exactly as given, character for character. Never shorten,
  rewrite, or make up a URL.

Output format (Slack mrkdwn — follow it exactly):

*🤖 AI News Daily — ${formatToday(timeZone)}*

*1. <original English headline>*
📝 <2-3 sentences in Vietnamese explaining what happened>
💡 *Vì sao đáng chú ý:* <1-2 sentences in Vietnamese on why an engineer should care>
🔗 <LINK|Source name>

*2. <original English headline>*
...

Continue this pattern up to number ${maxItems}.

Finish with one line summarising the day's overall theme:

📌 *Tổng kết:* <1-2 sentences in Vietnamese>

Formatting rules:
- Keep the headline in its original English; write everything else in Vietnamese.
- Slack mrkdwn only: *bold* uses single asterisks, and links use the exact form
  <https://example.com|TechCrunch AI>. Never use markdown links like [text](url).
- Do NOT use markdown headings (#), tables, or ** double asterisks — Slack
  renders none of them.
- Leave one blank line between items.
- Return ONLY the digest. No preamble, no closing remarks, no explanation of
  what you did.`;
}
