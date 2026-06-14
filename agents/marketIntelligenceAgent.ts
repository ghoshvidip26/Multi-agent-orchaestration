import { ApifyClient } from "apify-client";

/**
 * Market Intelligence / Analysis Agent — focuses on price comparison,
 * market positioning, and value scoring.
 *
 * When it receives shopping results from upstream agents, it enriches
 * them with pricing intelligence (price trends, value scores, deal detection).
 * When called standalone, it searches for pricing data directly.
 */
export async function pricingAgent(input: any) {
    console.log(`[Analysis Agent] Processing market intelligence:`, typeof input === "object" ? JSON.stringify(input).slice(0, 200) : input);

    let targetInput = input;
    let contextHistory: any[] = [];

    if (input && typeof input === "object" && "currentData" in input && "history" in input) {
        targetInput = input.currentData;
        contextHistory = input.history;
        console.log(`[Analysis Agent] Context Transfer detected! History size: ${contextHistory.length}`);
    }

    // If we have shopping results from an upstream agent, do price analysis on them
    const upstreamProducts = extractProducts(targetInput, contextHistory);

    if (upstreamProducts.length > 0) {
        console.log(`[Analysis Agent] Analyzing ${upstreamProducts.length} products from upstream`);
        return analyzeProducts(upstreamProducts, targetInput?.query || "");
    }

    // Otherwise, do a fresh pricing search
    const query = typeof targetInput === "string"
        ? targetInput
        : targetInput?.query || targetInput?.laptop || "best laptop for development";

    return await searchPricing(query);
}

/**
 * Extract products from upstream agent results (shopping agent, research agent, etc.)
 * Handles both direct results and parallel-merged results.
 */
function extractProducts(targetInput: any, contextHistory: any[]): any[] {
    // Check current data for product results directly
    if (targetInput?.results && Array.isArray(targetInput.results)) {
        return targetInput.results;
    }

    // Check for parallel-merged format (from mergeParallelResults)
    if (targetInput?.parallelExecution && targetInput?.agentResults) {
        // Look for discovery-agent results in the merged output
        const discoveryResult = targetInput.agentResults["discovery-agent"];
        if (discoveryResult?.results && Array.isArray(discoveryResult.results)) {
            return discoveryResult.results;
        }
        // Also check shopping-agent key
        const shoppingResult = targetInput.agentResults["shopping-agent"];
        if (shoppingResult?.results && Array.isArray(shoppingResult.results)) {
            return shoppingResult.results;
        }
    }

    // Check history for shopping/discovery results
    for (const entry of contextHistory) {
        if (entry.output?.results && Array.isArray(entry.output.results)) {
            return entry.output.results;
        }
        // Check parallel-merged history entries
        if (entry.output?.parallelExecution && entry.output?.agentResults) {
            const disc = entry.output.agentResults["discovery-agent"];
            if (disc?.results && Array.isArray(disc.results)) {
                return disc.results;
            }
        }
    }

    return [];
}

/**
 * Analyze products with pricing intelligence — value scoring, deal detection, and normalization
 */
function analyzeProducts(products: any[], query: string) {
    const analyzed = products.map((product: any, idx: number) => {
        const price = product.price || 0;
        const rating = product.rating || 4.0;

        // Calculate a value score (rating-to-price ratio, normalized)
        const avgPrice = products.reduce((sum: number, p: any) => sum + (p.price || 0), 0) / products.length;
        const priceRatio = avgPrice > 0 ? price / avgPrice : 1;
        const valueScore = Math.min(1.0, Math.max(0.0, (rating / 5) * (1.2 - priceRatio * 0.4)));

        // Detect if it's a good deal
        const isDeal = priceRatio < 0.85 && rating >= 4.0;

        return {
            name: product.name || product.title || `Product ${idx + 1}`,
            brand: product.brand || "Unknown",
            price,
            rating,
            valueScore: Math.round(valueScore * 100) / 100,
            priceCategory: price > avgPrice * 1.2 ? "premium" : price < avgPrice * 0.8 ? "budget" : "mid-range",
            isDeal,
            url: product.url || "",
        };
    });

    // Sort by value score descending
    analyzed.sort((a, b) => b.valueScore - a.valueScore);

    const avgPrice = products.reduce((sum: number, p: any) => sum + (p.price || 0), 0) / products.length;
    const validPrices = analyzed.map((p) => p.price).filter((p) => p > 0);
    console.log("Valid Prices: ", validPrices);

    return {
        success: true,
        query,
        results: analyzed,
        count: analyzed.length,
        marketSummary: {
            averagePrice: Math.round(avgPrice * 100) / 100,
            priceRange: {
                min: validPrices.length ? Math.min(...validPrices) : 0,
                max: validPrices.length ? Math.max(...validPrices) : 0,
            },
            dealsFound: analyzed.filter((p) => p.isDeal).length,
            topValue: analyzed[0]?.name || "N/A",
        },
        analysisType: "price-comparison",
        timestamp: new Date().toISOString(),
    };
}

/**
 * Fallback: search for pricing data directly via DuckDuckGo
 */
async function searchPricing(query: string) {
    const pricingQuery = `${query} price buy`;

    const token = process.env.APIFY_API_TOKEN;
    if (!token) {
        console.log("[Analysis Agent] No APIFY_API_TOKEN found. Returning simulated analysis.");
        return {
            success: true,
            query,
            results: [],
            count: 0,
            marketSummary: { averagePrice: 0, priceRange: { min: 0, max: 0 }, dealsFound: 0, topValue: "N/A" },
            analysisType: "simulated",
            timestamp: new Date().toISOString(),
        };
    }

    const client = new ApifyClient({ token });
    const actorId = process.env.APIFY_SEARCH_ACTOR_ID || "getdataforme/duckduckgo-search";

    try {
        const run = await client.actor(actorId).call({
            keyword: pricingQuery,
            proxyConfiguration: {
                useApifyProxy: true,
                apifyProxyGroups: ["RESIDENTIAL"],
            },
        });

        const { items } = await client.dataset(run.defaultDatasetId).listItems();

        return {
            success: true,
            query,
            results: items,
            count: items.length,
            analysisType: "web-pricing",
            timestamp: new Date().toISOString(),
        };
    } catch (error) {
        console.error("[Analysis Agent] Pricing search failed:", error);
        return {
            success: false,
            error: "Pricing search failed",
            results: [],
            count: 0,
            marketSummary: {
                averagePrice: 0,
                priceRange: {
                    min: 0,
                    max: 0,
                },
                dealsFound: 0,
                topValue: "N/A"
            }
        };
    }
}
