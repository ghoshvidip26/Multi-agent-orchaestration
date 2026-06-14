import { pricingAgent } from "@/agents/marketIntelligenceAgent";
import { recommendationAgent } from "@/agents/recommendationAgent";
import { researchAgent } from "@/agents/researchAgent";
import { reviewAgent } from "@/agents/reviewAgent";
import { shoppingAgent } from "@/agents/shoppingAgent";
import { agents, parallelGroups } from "@/lib/registry";
import { StateGraph, START, END, Annotation } from '@langchain/langgraph';

export type PlanStep = string | string[]; // string = sequential, string[] = parallel group

export const State = Annotation.Root({
    query: Annotation<string>(),
    research: Annotation<any>(),
    discovery: Annotation<any>(),
    analysis: Annotation<any>(),
    ranking: Annotation<any>(),
    review: Annotation<any>(),
    executionLog: Annotation<any[]>({
        reducer: (curr, next) => [...curr, ...next],
        default: () => [],
    }),
})


async function researchNode(state: typeof State.State) {
    const start = Date.now();
    const data = await researchAgent({ query: state.query });
    return {
        research: data,
        executionLog: [{
            node: "research",
            timestamp: Date.now(),
            elapsedMs: Date.now() - start,
            payloadSizeBytes: JSON.stringify(data).length,
            status: data.success ? "success" : "error"
        }]
    }
}

async function discoveryNode(state: typeof State.State) {
    const start = Date.now();
    const data = await shoppingAgent(state.query);

    return {
        discovery: data,
        executionLog: [{
            node: "discovery",
            timestamp: Date.now(),
            elapsedMs: Date.now() - start,
            payloadSizeBytes: JSON.stringify(data).length,
            status: data.success ? "success" : "error",
        }],
    };
}

async function rankingNode(state: typeof State.State) {
    const start = Date.now();
    const data = await recommendationAgent({
        research: state.research,
        discovery: state.discovery,
        analysis: state.analysis,
    });

    return {
        ranking: data,
        executionLog: [{
            node: "ranking",
            timestamp: Date.now(),
            elapsedMs: Date.now() - start,
            payloadSizeBytes: JSON.stringify(data).length,
            status: data.success ? "success" : "error",
        }],
    };

}

async function analysisNode(state: typeof State.State) {
    const start = Date.now();
    const data = await pricingAgent({
        currentData: state.research,
    });

    return {
        analysis: data,
        executionLog: [{
            node: "analysis",
            timestamp: Date.now(),
            elapsedMs: Date.now() - start,
            payloadSizeBytes: JSON.stringify(data).length,
            status: data.success ? "success" : "error",
        }],
    };
}

async function reviewNode(state: typeof State.State) {
    const start = Date.now();
    const data = await reviewAgent({ currentData: state.ranking });
    return {
        review: data,
        executionLog: [{
            node: "review",
            timestamp: Date.now(),
            elapsedMs: Date.now() - start,
            payloadSizeBytes: JSON.stringify(data).length,
            status: data.success ? "success" : "error",
        }],
    };
}

const workflow = new StateGraph(State)
    .addNode("researchAgent", researchNode)
    .addNode("discoveryAgent", discoveryNode)
    .addNode("analysisAgent", analysisNode)
    .addNode("rankingAgent", rankingNode)
    .addNode("reviewAgent", reviewNode)

    .addEdge(START, "researchAgent")

    .addEdge("researchAgent", "analysisAgent")
    .addEdge("researchAgent", "discoveryAgent")

    .addEdge("analysisAgent", "rankingAgent")
    .addEdge("discoveryAgent", "rankingAgent")

    .addEdge("rankingAgent", "reviewAgent")
    .addEdge("reviewAgent", END)
    .compile();

export interface StructuredPlan {
    steps: PlanStep[];
    isParallel: boolean;
}

const FALLBACK_PLAN: StructuredPlan = {
    steps: [
        ["research-agent", "discovery-agent"], // parallel
        "analysis-agent",
        "ranking-agent",
        "review-agent",
    ],
    isParallel: true,
};
/**
 * Plan a workflow. Returns a structured plan where each step can be either:
 * - A single agent ID (runs alone)
 * - An array of agent IDs (run in parallel)
 */


export async function fetchPlanFromHermes(prompt: string): Promise<StructuredPlan> {
    const systemPrompt = `
You are an agent planner for a multi-agent orchestration system.

Available Agents:

${JSON.stringify(agents, null, 2)}

Parallel Execution Groups (agents in the same array can run concurrently):
${JSON.stringify(parallelGroups, null, 2)}

Based on the user's prompt, select the appropriate agents and their execution order.
Return a JSON array where:
- A string means that agent runs alone (sequentially)
- An array of strings means those agents run in parallel

Example: [["research-agent", "discovery-agent"], "analysis-agent", "ranking-agent", "review-agent"]
This means research and discovery run in parallel, then analysis, then ranking, then review sequentially.

Do not include any other text in your response besides the JSON array.
`;

    try {
        const response = await fetch("http://localhost:8642/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": "Bearer change-me-local-dev",
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: "hermes-agent",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: prompt }
                ]
            })
        });

        if (!response.ok) {
            console.error(`[Planner] Hermes LLM returned status ${response.status}. Using fallback plan.`);
            return FALLBACK_PLAN;
        }

        const data = await response.json();
        const content = data.choices[0]?.message?.content;
        if (!content) {
            console.error("[Planner] Hermes LLM returned empty content. Using fallback plan.");
            return FALLBACK_PLAN;
        }

        // Try parsing JSON array from the response
        let planArray: PlanStep[];
        try {
            planArray = JSON.parse(content);
        } catch {
            const match = content.match(/\[[\s\S]*\]/);
            if (match) {
                planArray = JSON.parse(match[0]);
            } else {
                throw new Error("Could not extract JSON array from response.");
            }
        }

        if (Array.isArray(planArray) && planArray.length > 0) {
            console.log("[Planner] Generated plan from Hermes:", planArray);
            const hasParallel = planArray.some((step) => Array.isArray(step));
            return { steps: planArray, isParallel: hasParallel };
        } else {
            console.error("[Planner] Generated plan was not a valid array. Using fallback plan.");
        }

    } catch (error) {
        console.error("[Planner] Error communicating with Hermes LLM:", error);
    }
    return FALLBACK_PLAN;
}

export async function plan(prompt: string): Promise<{
    plan: StructuredPlan;
    result: typeof State.State;
}> {
    let resolvedPlan: StructuredPlan;
    try {
        resolvedPlan = await fetchPlanFromHermes(prompt);
        console.log("[Planner] Hermes plan:", resolvedPlan.steps);
    } catch (error) {
        console.warn("[Planner] Hermes unavailable, using fallback plan:", error);
        resolvedPlan = FALLBACK_PLAN;
    }
    const result = await workflow.invoke({ query: prompt });

    console.log("[Planner] Execution complete. Log:", result.executionLog);

    return { plan: resolvedPlan, result };
}