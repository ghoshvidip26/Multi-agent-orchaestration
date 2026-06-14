import { NextRequest, NextResponse } from "next/server";
import { plan } from "@/orchestrator/planner";
import {cache} from '@/lib/cache'
import { generateCacheKey } from "@/lib/cacheKey";

export async function POST(req: NextRequest) {
    try {
        const { prompt } = await req.json();
        const cacheKey = generateCacheKey(prompt);
        console.log("Cache key: ",cacheKey)

        const cachedResult = cache.get(cacheKey);
        console.log("Cached Result: ",cachedResult)
        if(cachedResult){
            console.log(`[CACHE HIT] ${cacheKey}`);
            return NextResponse.json({
                success: true,
                source: "cache",
                ...cachedResult,
            });
        }
        const structuredPlan = await plan(prompt);
        

        // Flatten for backward-compatible `workflow` field (UI step display)
        const flatWorkflow = structuredPlan.plan.steps.flatMap((step) =>
            Array.isArray(step) ? step : [step]
        );
        const responsePayload = {
            workflow: flatWorkflow,
            structuredPlan: structuredPlan.plan.steps,
            isParallel: structuredPlan.plan.isParallel,
            executionLog: structuredPlan.result.executionLog,
            result: structuredPlan.result,
            prompt,
        }
        cache.set(cacheKey, responsePayload);
        console.log(`[CACHE STORE] key="${cacheKey}" from prompt="${prompt}"`);
        return NextResponse.json({
            success: true,
            ...responsePayload,
        });
    } catch (error) {
        return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
    }
}
