export async function recommendationAgent(input: any) {
    console.log("[Recommendation Agent] Processing recommendations for input:", JSON.stringify(input));

    let targetInput = input;
    let contextHistory = [];
    if (input && typeof input === "object" && "currentData" in input && "history" in input) {
        targetInput = input.currentData;
        contextHistory = input.history;
        console.log(`[Recommendation Agent] Context Transfer detected! Read history size: ${contextHistory.length}`);
    }

    let products: any[] = [];
    if (typeof targetInput === "string") {
        products = [{ name: targetInput, score: 0.95 }];
    } else if (targetInput && Array.isArray(targetInput.results)) {
        products = targetInput.results;
    } else if (targetInput && typeof targetInput === "object") {
        products = [targetInput];
    }

    // Sort products or generate recommendation score
    const recommendations = products.map((p: any, idx: number) => {
        const baseScore = p.rating ? p.rating / 5 : 0.9 - (idx * 0.1);
        return {
            name: p.name || p.laptop || "Recommended Item",
            score: Math.min(1.0, Math.max(0.0, baseScore)),
            reason: baseScore > 0.8 ? "Highly rated by users" : "Good budget alternative"
        };
    }).sort((a, b) => b.score - a.score);

    return {
        success: true,
        recommendations,
        bestChoice: recommendations[0] || null,
        recommendationDate: new Date().toISOString()
    };
}
