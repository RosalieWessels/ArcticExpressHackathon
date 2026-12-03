import { Keenable } from "keenable";
import { AppError } from "@/lib/http";
import type { ResearchContext } from "@/types";

export async function researchTopic(topic: string): Promise<ResearchContext> {
  const apiKey = process.env.KEENABLE_API_KEY;
  if (!apiKey) {
    return {
      topic, provider: "mock",
      summary: `Demo research for “${topic}”. Verify dates, names, and any numerical claims with primary sources before recording.`,
      sources: [{ title: "Example source placeholder", url: "https://example.org/" }],
    };
  }
  try {
    const client = new Keenable({ apiKey, timeoutMs: 8000, maxRetries: 0 });
    const response = await client.search(topic, { maxResults: 5, snippetMaxLength: 600 });
    const sources = response.results.filter(({ url }) => /^https?:\/\//i.test(url))
      .map(({ title, url, snippet }) => ({ title: title.slice(0, 300), url, excerpt: snippet.slice(0, 600) }));
    return {
      topic, sources, provider: "keenable",
      summary: sources.length
        ? "Review these search results and their source pages before incorporating factual claims."
        : "Keenable returned no source pages for this topic.",
    };
  } catch {
    throw new AppError(502, "Keenable search is unavailable.");
  }
}
