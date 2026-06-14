import { NextResponse } from "next/server";

const agents = [
    {
        id: "research-agent",
        name: "Research Agent",
        description: "Performs research and gathers information.",
        endpoint: "/api/agents/discover",
        capabilities: ["research", "analysis"],
        reputation: 94,
        active: true,
    },
    {
        id: "architecture-agent",
        name: "Architecture Agent",
        description: "Creates system designs and workflows.",
        endpoint: "/api/agents/recommendation",
        capabilities: ["architecture", "planning"],
        reputation: 92,
        active: true,
    },
    {
        id: "execution-agent",
        name: "Execution Agent",
        description: "Executes delegated tasks.",
        endpoint: "/api/agents/shopping",
        capabilities: ["execution", "automation"],
        reputation: 96,
        active: true,
    },
];

export async function GET() {
    return NextResponse.json({ agents });
}