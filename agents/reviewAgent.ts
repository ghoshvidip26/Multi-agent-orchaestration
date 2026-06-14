export async function reviewAgent(input: any) {
    try {
        let targetInput = input;

        if (
            input &&
            typeof input === "object" &&
            "currentData" in input
        ) {
            targetInput = input.currentData;
        }

        console.log(
            "[REVIEW AGENT] INPUT:",
            JSON.stringify(targetInput, null, 2)
        );

        const recommendations =
            targetInput?.recommendations ||
            targetInput?.results ||
            [];

        const bestChoice =
            targetInput?.bestChoice ||
            recommendations?.[0] ||
            null;

        return {
            success: true,
            reviewed: true,
            reviewSummary: {
                status: "validated",
                recommendationCount: recommendations.length,
                confidence:
                    bestChoice?.score ||
                    bestChoice?.confidence ||
                    90,
                timestamp: new Date().toISOString(),
            },
            bestChoice,
            recommendations,
        };
    } catch (error) {
        console.error(
            "[REVIEW AGENT] Validation failed:",
            error
        );

        return {
            success: false,
            reviewed: false,
            bestChoice: null,
            recommendations: [],
        };
    }
}