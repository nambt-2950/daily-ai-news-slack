import 'dotenv/config';

import { generateContent } from './ai/gemini.js';
import { config } from './config.js';
import { collectRecentArticles } from './news/collector.js';
import { buildAiNewsPrompt } from './prompts/aiNews.js';
import { sendToSlack } from './slack/webhook.js';

/**
 * Orchestrates the daily AI news flow:
 * collect articles -> build prompt -> summarise -> send to Slack.
 *
 * This entry point only coordinates the services. It contains no feed, Gemini,
 * or Slack implementation details.
 *
 * Pass `--dry-run` to print the digest instead of posting it, which is the
 * safe way to try prompt or source changes without notifying the channel.
 */
async function main(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');

  console.log(`Collecting AI news from the last ${config.windowHours}h...`);
  const articles = await collectRecentArticles({ windowHours: config.windowHours });

  // Every source failing at once means the feeds or the network are broken,
  // not that the AI world went quiet. Fail loudly instead of posting nothing.
  if (articles.length === 0) {
    throw new Error(
      `No articles found in the last ${config.windowHours}h. All sources are likely unreachable.`,
    );
  }

  console.log(`Collected ${articles.length} article(s). Writing the digest...`);
  const digest = await generateContent(
    buildAiNewsPrompt({
      articles,
      maxItems: config.maxItems,
      windowHours: config.windowHours,
      timeZone: config.timeZone,
    }),
  );

  if (isDryRun) {
    console.log('\n--- DRY RUN: digest not sent to Slack ---\n');
    console.log(digest);
    return;
  }

  console.log('Sending the digest to Slack...');
  await sendToSlack(digest);

  console.log('Daily AI news digest sent successfully.');
}

main().catch((error) => {
  console.error('Application failed:', error);
  process.exit(1);
});
