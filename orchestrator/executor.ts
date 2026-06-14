import { PlanStep } from "./planner";

/**
 * Execute a structured workflow plan with support for parallel agent execution.
 *
 * When a step is a string, it runs that single agent sequentially.
 * When a step is an array of strings, all agents in the array run in parallel
 * and their results are merged before moving to the next step.
 */
export async function execute(workflow: PlanStep[], prompt: string) {
    let context: any = prompt;

    for (const step of workflow) {
        if (Array.isArray(step)) {
            // Parallel execution: run all agents in this group concurrently
            console.log(`[Executor] Running agents in parallel: [${step.join(", ")}]`);

            const results = await Promise.all(
                step.map((agentName) =>
                    callAgent(agentName, context)
                )
            );

            // Merge parallel results into a combined context
            context = mergeResults(results, step);
        } else {
            // Sequential execution: run single agent
            console.log(`[Executor] Running agent sequentially: ${step}`);
            context = await callAgent(step, context);
        }
    }

    return context;
}

async function callAgent(agentName: string, input: any) {
    const response = await fetch("http://localhost:3000/api/call-agent", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            agentName,
            input,
        }),
    });

    return response.json();
}

/**
 * Merge results from parallel agents into a unified context object.
 * Each agent's output is stored under its name, plus a combined `results` array.
 */
function mergeResults(results: any[], agentNames: string[]) {
    const merged: any = {
        success: true,
        parallelExecution: true,
        agents: agentNames,
        agentResults: {} as Record<string, any>,
        results: [] as any[],
        context: [] as any[],
        timestamp: new Date().toISOString(),
    };

    for (let i = 0; i < results.length; i++) {
        const agentName = agentNames[i];
        const result = results[i];
        merged.agentResults[agentName] = result;

        // Aggregate results arrays
        if (result?.results && Array.isArray(result.results)) {
            merged.results.push(...result.results);
        }

        // Aggregate context arrays (from research agent)
        if (result?.context && Array.isArray(result.context)) {
            merged.context.push(...result.context);
        }
    }

    merged.count = merged.results.length;
    return merged;
}
