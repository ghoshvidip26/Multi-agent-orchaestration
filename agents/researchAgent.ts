import { ApifyClient } from "apify-client";

/**
 * Research Agent — gathers broad context, background information, and
 * relevant summaries to ground downstream agents.
 *
 * Unlike the pricing/analysis agent which focuses on price comparison,
 * this agent searches for general context: reviews, feature comparisons,
 * specs, and editorial content.
 */
export async function researchAgent(input: any) {
    console.log(`[Research Agent] Gathering context for:`, typeof input === "object" ? JSON.stringify(input) : input);

    let targetInput = input;
    let contextHistory: any[] = [];

    if (input && typeof input === "object" && "currentData" in input && "history" in input) {
        targetInput = input.currentData;
        contextHistory = input.history;
        console.log(`[Research Agent] Context Transfer detected! History size: ${contextHistory.length}`);
    }

    // Extract the query string
    const query = typeof targetInput === "string"
        ? targetInput
        : targetInput?.query || targetInput?.laptop || "best laptop for development";

    const researchQuery = `${query} review comparison features specs`;

    const token = process.env.APIFY_API_TOKEN;
    if (token) {
        const actorId = process.env.APIFY_SEARCH_ACTOR_ID || "getdataforme/duckduckgo-search";
        try {
            console.log(`[Research Agent] Searching for background context: "${researchQuery}"`);
            const client = new ApifyClient({ token });

            const run = await client.actor(actorId).call({
                keyword: researchQuery,
                proxyConfiguration: {
                    useApifyProxy: true,
                    apifyProxyGroups: ["RESIDENTIAL"],
                },
            });

            const { items } = await client.dataset(run.defaultDatasetId).listItems();

            // Extract and summarize relevant context from search results
            const contextItems = items.slice(0, 8).map((item: any) => ({
                title: item.title || "Untitled",
                snippet: item.description || item.snippet || "",
                url: item.url || "",
                source: item.source || "web",
            }));

            return {
                success: true,
                query,
                context: contextItems,
                summary: `Found ${contextItems.length} relevant sources for "${query}"`,
                researchType: "web-context",
                count: contextItems.length,
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            console.warn("[Research Agent] Web search failed, using fallback:", String(error));
        }
    } else {
        console.log("[Research Agent] No APIFY_API_TOKEN found. Using simulated context.");
    }

    // Fallback: generate simulated research context
    const fallbackContext = generateFallbackContext(query);

    return {
        success: true,
        query,
        context: fallbackContext,
        summary: `Generated simulated context for "${query}"`,
        researchType: "simulated",
        count: fallbackContext.length,
        timestamp: new Date().toISOString(),
    };
}

function generateFallbackContext(query: string) {
    const lowerQuery = query.toLowerCase();

    if (lowerQuery.includes("laptop") || lowerQuery.includes("gaming") || lowerQuery.includes("macbook")) {
        return [
            { title: "Best Laptops 2025 - Expert Reviews", snippet: "Comprehensive comparison of top laptops across categories including gaming, productivity, and ultraportables.", url: "", source: "review-site" },
            { title: "Laptop Buying Guide", snippet: "Key factors: processor (M3/i9/Ryzen 9), RAM (16-64GB), storage (SSD), display quality, and battery life.", url: "", source: "guide" },
            { title: "Gaming vs Productivity Laptops", snippet: "Gaming laptops prioritize GPU and cooling; productivity laptops focus on battery, weight, and display accuracy.", url: "", source: "comparison" },
        ];
    }

    return [
        { title: `${query} - Overview`, snippet: `General context and background information about ${query}.`, url: "", source: "web" },
        { title: `${query} - Comparison Guide`, snippet: `Factors to consider when evaluating options for ${query}.`, url: "", source: "guide" },
    ];
}
