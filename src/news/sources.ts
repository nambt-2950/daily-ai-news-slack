/**
 * The feeds the digest is built from.
 *
 * This module is only responsible for describing WHERE news comes from. It
 * knows nothing about fetching, parsing, Gemini, or Slack.
 *
 * A source going offline or changing its feed URL must never break the run:
 * the fetcher skips failing sources and continues with the rest.
 */
export interface NewsSource {
  /** Shown to the reader, so keep it short and recognisable. */
  name: string;
  /** RSS or Atom feed URL. */
  url: string;
  /**
   * True for general-purpose feeds that also publish non-AI stories. Their
   * items are kept only when the title or excerpt mentions an AI topic.
   */
  aiOnly?: boolean;
}

export const NEWS_SOURCES: NewsSource[] = [
  // --- Tech publications ---
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { name: 'The Verge AI', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { name: 'Ars Technica AI', url: 'https://arstechnica.com/ai/feed/' },
  { name: 'MIT Tech Review AI', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed' },
  { name: 'MarkTechPost', url: 'https://www.marktechpost.com/feed/' },
  // VentureBeat's /category/ai/ feed has gone stale, so the main feed is used
  // with keyword filtering instead.
  { name: 'VentureBeat', url: 'https://venturebeat.com/feed/', aiOnly: true },

  // --- First-party lab and vendor announcements ---
  { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
  { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
  { name: 'Google AI', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Google Research', url: 'https://research.google/blog/rss/' },
  { name: 'Meta Engineering', url: 'https://engineering.fb.com/category/ml-applications/feed/' },
  { name: 'AWS Machine Learning', url: 'https://aws.amazon.com/blogs/machine-learning/feed/' },
  { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },

  // --- Practitioner and community coverage ---
  { name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', aiOnly: true },
  { name: 'Hacker News', url: 'https://hnrss.org/frontpage?points=150', aiOnly: true },
];

/**
 * Lowercase markers used to decide whether an item from an `aiOnly` source is
 * actually about AI. Deliberately broad — a missed story costs more than an
 * occasional off-topic one, which Gemini drops during selection anyway.
 */
export const AI_KEYWORDS: string[] = [
  ' ai ',
  'a.i.',
  'artificial intelligence',
  'machine learning',
  'deep learning',
  'neural network',
  'llm',
  'large language model',
  'genai',
  'generative ai',
  'transformer',
  'chatbot',
  'openai',
  'chatgpt',
  'anthropic',
  'claude',
  'gemini',
  'deepmind',
  'llama',
  'mistral',
  'deepseek',
  'qwen',
  'hugging face',
  'nvidia',
  'copilot',
  'agentic',
  'ai agent',
  'diffusion model',
  'inference',
  'fine-tun',
  'prompt engineering',
];
