import { GoogleGenAI } from '@google/genai';

import { config } from '../config.js';

// Transient failures worth retrying: rate limiting and server-side outages.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 4;
const BASE_DELAY_MS = 2000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return typeof status === 'number' && RETRYABLE_STATUS.has(status);
}

/**
 * Generates content from Gemini for the given prompt.
 *
 * This module is only responsible for communicating with the Gemini API. The
 * prompt content itself is provided by the caller, so this function is
 * task-agnostic.
 *
 * Transient errors (rate limiting, temporary model overload) are retried with
 * exponential backoff, since Gemini can briefly return 503 during demand spikes.
 *
 * @param prompt The fully-built prompt to send to Gemini.
 * @returns The generated text content.
 * @throws If the API key is missing or the API call/response is invalid.
 */
export async function generateContent(prompt: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const ai = new GoogleGenAI({ apiKey });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: prompt,
      });

      const text = response.text?.trim();

      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }

      return text;
    } catch (error) {
      // Log the underlying error for debugging, but never the API key.
      console.error(`Gemini API error (attempt ${attempt}/${MAX_ATTEMPTS}):`, error);

      // Retry transient failures with exponential backoff; give up otherwise.
      if (isRetryable(error) && attempt < MAX_ATTEMPTS) {
        const wait = BASE_DELAY_MS * 2 ** (attempt - 1);
        console.log(`Transient Gemini error, retrying in ${wait}ms...`);
        await delay(wait);
        continue;
      }

      throw new Error('Failed to generate the AI news digest from Gemini.');
    }
  }

  // Unreachable: the loop either returns or throws on the final attempt.
  throw new Error('Failed to generate the AI news digest from Gemini.');
}
