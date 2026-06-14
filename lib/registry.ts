export const agents = [
    {
        id: "research-agent",
        name: "Research Agent",
        skills: ["research", "context"],
        reputation: 95,
        priority: 1,
        description: "Gathers background context, reviews, and feature information to ground downstream agents.",
    },
    {
        id: "discovery-agent",
        name: "Discovery Agent",
        skills: ["discover", "search"],
        reputation: 92,
        priority: 1,
        description: "Searches for products and candidate options matching the user's intent.",
    },
    {
        id: "analysis-agent",
        name: "Analysis Agent",
        skills: ["analysis", "pricing"],
        reputation: 94,
        priority: 1,
        description: "Compares prices, calculates value scores, and detects deals from shopping results.",
    },
    {
        id: "ranking-agent",
        name: "Ranking Agent",
        skills: ["ranking"],
        reputation: 96,
        priority: 1,
        description: "Scores candidates and selects the best fit based on combined signals.",
    },
    {
        id: "review-agent",
        name: "Review Agent",
        skills: ["validation", "review"],
        reputation: 93,
        priority: 1,
        description: "Validates the final result for consistency, clarity, and completeness.",
    },
];

/**
 * Parallel execution groups — agents in the same group can run concurrently.
 * Groups execute sequentially (group 1 finishes before group 2 starts).
 * Results from parallel agents are merged before passing to the next group.
 */
export const parallelGroups: string[][] = [
    ["research-agent", "discovery-agent"],  // Phase 1: gather context AND search products in parallel
    ["analysis-agent"],                      // Phase 2: analyze combined results
    ["ranking-agent"],                       // Phase 3: rank
    ["review-agent"],                        // Phase 4: validate
];

export function discoverAgents(skill: string) {
    return agents.filter((agent) =>
        agent.skills.includes(skill)
    );
}

export function getParallelPlan(): string[][] {
    return parallelGroups;
}
