# Daily AI News Slack

A small Node.js + TypeScript CLI that collects the latest AI news from RSS
feeds, has Google Gemini write a Vietnamese digest of the most important
stories, and posts it to Slack via an Incoming Webhook.

It is designed to run once and exit, and runs daily on GitHub Actions.

## Why RSS instead of asking Gemini directly

A language model has no reliable knowledge of what happened today, so asking it
for "today's AI news" produces plausible-looking but invented headlines and
links. This app therefore fetches real articles first and lets Gemini only
select, translate, and summarise them. Every link in the digest comes from a
feed, not from the model.

## Requirements

- Node.js 18+ (Node 22 recommended — uses native `fetch`)
- A Gemini API Key
- A Slack Incoming Webhook URL

## Installation

```bash
npm install
```

## Environment Setup

Copy the example file and fill in your credentials:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=
SLACK_WEBHOOK_URL=
```

`.env` is git-ignored and must never be committed.

### Optional settings

All of these have working defaults, so they can be left empty.

| Variable            | Default              | Meaning                                            |
| ------------------- | -------------------- | -------------------------------------------------- |
| `NEWS_WINDOW_HOURS` | `24`                 | How far back an article counts as news             |
| `NEWS_MAX_ITEMS`    | `8`                  | How many stories the digest contains               |
| `GEMINI_MODEL`      | `gemini-3.5-flash`   | Model used to write the digest                     |
| `TIME_ZONE`         | `Asia/Ho_Chi_Minh`   | Time zone for the dates shown to readers           |

## Run Locally

Preview the digest without posting anything to Slack:

```bash
npm run dev -- --dry-run
```

Run for real:

```bash
npm run dev
```

Expected output:

```text
Collecting AI news from the last 24h...
TechCrunch AI: 4 recent article(s)
...
Collected 15 article(s). Writing the digest...
Sending the digest to Slack...
Daily AI news digest sent successfully.
```

Individual feeds that are down are reported as `Skipping <source>: ...` and do
not fail the run.

## Build

```bash
npm run build
```

## Run Production

```bash
npm start
```

## Architecture

Each module has a single responsibility:

- [src/news/sources.ts](src/news/sources.ts) — the feed list and the AI keyword
  list. Describes *where* news comes from; knows nothing about fetching.
- [src/news/feedParser.ts](src/news/feedParser.ts) — a dependency-free RSS 2.0 /
  Atom / RDF parser. Pure function: XML in, articles out, no network.
- [src/news/collector.ts](src/news/collector.ts) — fetches every feed
  concurrently, then filters to recent, on-topic, de-duplicated stories.
- [src/prompts/aiNews.ts](src/prompts/aiNews.ts) — builds the digest prompt.
  Describes *what* Gemini should produce; knows nothing about the APIs.
- [src/ai/gemini.ts](src/ai/gemini.ts) — talks to the Gemini API. Validates the
  API key, calls the model with retries, and returns the generated text.
- [src/slack/webhook.ts](src/slack/webhook.ts) — posts to the Slack Incoming
  Webhook, splitting long digests across messages. Never logs the webhook URL.
- [src/config.ts](src/config.ts) — reads the optional environment settings.
- [src/index.ts](src/index.ts) — the entry point. Only orchestrates the flow:
  collect articles → build prompt → generate digest → send to Slack.

```text
RSS feeds ──▶ collector ──▶ prompt ──▶ Gemini ──▶ Slack
              (real links, filtered)   (selects & summarises in Vietnamese)
```

### Reliability behaviour

- A feed that is unreachable, slow (15s timeout), or unparsable is skipped with
  a warning. The run continues with the remaining sources.
- The run fails only when *every* source yields nothing, which means the feeds
  or the network are broken rather than the news being quiet.
- Transient Gemini errors (429/5xx) are retried up to 4 times with exponential
  backoff.
- Articles are de-duplicated by URL (ignoring tracking parameters) and by
  headline, so the same story syndicated across feeds appears once.

## Adding or changing a news source

Add an entry to `NEWS_SOURCES` in
[src/news/sources.ts](src/news/sources.ts):

```ts
{ name: 'My Source', url: 'https://example.com/feed/' }
```

For a general-purpose feed that also publishes non-AI stories, set
`aiOnly: true` so only items matching `AI_KEYWORDS` are kept.

Then verify it with `npm run dev -- --dry-run`.

## GitHub Actions Deployment

The app runs automatically every day via GitHub Actions —
see [.github/workflows/daily-ai-news.yml](.github/workflows/daily-ai-news.yml).

### Required GitHub Secrets

Configure these in the repository:
`Settings → Secrets and variables → Actions → Repository secrets`

- `GEMINI_API_KEY`
- `SLACK_WEBHOOK_URL`

The optional settings above can be set as repository **variables** (same page,
`Variables` tab) instead of secrets. Leaving them unset uses the defaults.

Secrets are injected into the app as environment variables at run time. No
`.env` file is created on the runner, and no secret value is ever committed.

### Schedule

Runs daily around **08:23 Asia/Ho_Chi_Minh** (UTC+7), configured as
`23 1 * * *` (01:23 UTC) since GitHub Actions cron uses UTC.

> Note: GitHub's scheduler is best-effort and can start late — sometimes by
> hours — especially at round-hour times, which is why an off-the-hour minute
> is used here. There is no guarantee of exact delivery time. For strict
> timing, an external scheduler (e.g. a cloud cron) triggering the workflow
> via the API would be required.

### Manual Execution

To run on demand without waiting for the schedule:

`Actions → Daily AI News → Run workflow`

### Workflow Process

```text
Checkout
    ↓
Setup Node.js 22 (with npm cache)
    ↓
npm ci
    ↓
npm run build
    ↓
npm start
```

The job runs on `ubuntu-latest`. If the app exits with a non-zero code
(missing secret, no articles at all, Gemini failure, or Slack failure), the
workflow fails — it never reports success on error.

## Known limitations

- **No cross-day memory.** The app has no state between runs, so a story that
  stays in a feed for two days can appear twice. The publish-time window keeps
  this rare. Persisting seen URLs (e.g. committing a JSON file back to the
  repo) would remove it entirely.
- **Anthropic has no public RSS feed**, so its announcements are only picked up
  indirectly via Hacker News and the tech press.
- **Feeds go stale silently.** VentureBeat's AI category feed stopped updating
  and is replaced here by its main feed with keyword filtering. It is worth
  reviewing the per-source counts in the run log occasionally.
