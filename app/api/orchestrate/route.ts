import { NextRequest, NextResponse } from "next/server";
import { plan } from "@/orchestrator/planner";

export async function POST(req: NextRequest) {
    try {
        const { prompt } = await req.json();
        const structuredPlan = await plan(prompt);

        // Flatten for backward-compatible `workflow` field (UI step display)
        const flatWorkflow = structuredPlan.plan.steps.flatMap((step) =>
            Array.isArray(step) ? step : [step]
        );

        return NextResponse.json({
            success: true,
            workflow: flatWorkflow,
            structuredPlan: structuredPlan.plan.steps,
            isParallel: structuredPlan.plan.isParallel,
            executionLog: structuredPlan.result.executionLog,
            result: structuredPlan.result,
            prompt,
        });
    } catch (error) {
        return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
    }
}
