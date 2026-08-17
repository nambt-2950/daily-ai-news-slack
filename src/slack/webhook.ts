/**
 * Posts the digest to Slack via an Incoming Webhook.
 *
 * This module is only responsible for talking to Slack. It never logs the
 * webhook URL or any other sensitive information.
 */

/**
 * Longest text we post in one message. Slack accepts more, but truncates long
 * messages into a "click to expand" snippet, which hides most of the digest.
 */
const MAX_MESSAGE_LENGTH = 3000;

/** Pause between messages, so Slack keeps them in order and does not rate-limit. */
const MESSAGE_INTERVAL_MS = 400;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Splits text into Slack-sized chunks.
 *
 * Splitting prefers blank lines, then single line breaks, so an individual news
 * item is never cut in half. A single line longer than the limit is hard-split
 * as a last resort.
 */
export function splitMessage(text: string, maxLength = MAX_MESSAGE_LENGTH): string[] {
  const chunks: string[] = [];
  let current = '';

  const flush = (): void => {
    if (current.trim()) {
      chunks.push(current.trim());
    }
    current = '';
  };

  for (const paragraph of text.split(/\n{2,}/)) {
    // Oversized paragraph: break it down by lines before packing.
    const pieces =
      paragraph.length > maxLength ? paragraph.split('\n') : [paragraph];

    for (const piece of pieces) {
      let rest = piece;

      // A single line that still exceeds the limit can only be cut mid-text.
      while (rest.length > maxLength) {
        flush();
        chunks.push(rest.slice(0, maxLength));
        rest = rest.slice(maxLength);
      }

      const candidate = current ? `${current}\n\n${rest}` : rest;

      if (candidate.length > maxLength) {
        flush();
        current = rest;
      } else {
        current = candidate;
      }
    }
  }

  flush();
  return chunks;
}

/** Posts a single message. Throws on any network or non-2xx response. */
async function postMessage(webhookUrl: string, text: string): Promise<void> {
  let response: Response;

  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    });
  } catch (error) {
    // Network-level failure. Do not log the webhook URL.
    console.error('Slack request error:', error);
    throw new Error('Failed to send the digest to Slack.');
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    console.error(
      `Slack responded with status ${response.status} ${response.statusText}: ${body}`,
    );
    throw new Error('Failed to send the digest to Slack.');
  }
}

/**
 * Sends a message to Slack, splitting it across several posts when needed.
 *
 * @param message The digest text to post.
 * @throws If the webhook URL is missing or any request fails.
 */
export async function sendToSlack(message: string): Promise<void> {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;

  if (!webhookUrl) {
    throw new Error('SLACK_WEBHOOK_URL is not configured.');
  }

  const chunks = splitMessage(message);

  for (const [index, chunk] of chunks.entries()) {
    if (index > 0) {
      await delay(MESSAGE_INTERVAL_MS);
    }

    console.log(`Sending message ${index + 1}/${chunks.length} to Slack...`);
    await postMessage(webhookUrl, chunk);
  }
}
