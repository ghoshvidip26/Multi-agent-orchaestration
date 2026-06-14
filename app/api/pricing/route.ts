import { NextResponse } from "next/server";
import {pricingAgent} from '@/agents/marketIntelligenceAgent'
export async function POST(req: Request) {
    const body = await req.json();
    const {input} = body;
    if (!input || typeof input !== "string") {
        return NextResponse.json(
            { error: "Invalid input. 'input' query string must be provided." },
            { status: 400 }
        );
    }
    const result = await pricingAgent(input);
    return NextResponse.json(result)
}