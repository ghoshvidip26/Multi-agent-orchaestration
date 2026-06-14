import {
    pricingAgent,
} from "@/agents/marketIntelligenceAgent";

import {
    researchAgent,
} from "@/agents/researchAgent";

import {
    shoppingAgent,
} from "@/agents/shoppingAgent";

import {
    recommendationAgent,
} from "@/agents/recommendationAgent";

import { reviewAgent } from "@/agents/reviewAgent";

import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
    try {
        const { agentName, input } = await req.json();

        console.log(`\n[AGENTS ENGINE] Incoming request for Agents [${agentName.toUpperCase()}]`);

        // Check for Context Transfer format
        if (input && typeof input === "object" && "currentData" in input && "history" in input) {
            console.log(`[CONTEXT TRANSFER] Reading envelope:`);
            console.log(` - Original Intent: "${input.query}"`);
            console.log(` - Execution History Depth: ${input.history?.length || 0}`);
            console.log(` - Metadata Caller: ${input.metadata?.caller || "unknown"}`);
        } else {
            console.log(`[LEGACY REQUEST] Raw payload received:`, typeof input === "object" ? "JSON Object" : input);
        }

        let result;
        switch (agentName) {
            case "research-agent":
                console.log("[ROUTER] Research Agent → context gathering");
                result = await researchAgent(input);
                break;

            case "discovery-agent":
                console.log("[ROUTER] Discovery Agent → product search");
                result = await shoppingAgent(input);
                break;

            case "analysis-agent":
                console.log("[ROUTER] Analysis Agent → price intelligence");
                result = await pricingAgent(input);
                break;

            case "ranking-agent":
                console.log("[ROUTER] Ranking Agent → recommendations");
                result = await recommendationAgent(input);
                break;

            case "review-agent":
                console.log("[ROUTER] Review Agent → validation");
                result = await reviewAgent(input);
                break;

            default:
                console.error(`[ROUTER] Unknown Agent: ${agentName}`);

                return NextResponse.json(
                    {
                        error: `Agent not found: ${agentName}`,
                    },
                    {
                        status: 404,
                    }
                );
        }

        return NextResponse.json(result);
    } catch (error) {
        console.error("[AGENTS ENGINE] Error handling call-agent request:", error);
        return NextResponse.json({ error: String(error) }, { status: 500 });
    }
}
