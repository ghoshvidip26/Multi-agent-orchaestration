"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import FlowGraph from "./components/FlowGraph";

type PanelTab = "workspace" | "workforce" | "settings";

type CompletedStep = {
  id: string;
  title: string;
  elapsedMs: number;
  status: "done" | "error";
  payloadSizeBytes: number;
};

type Agent = {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  capabilities: string[];
  active: boolean;
  reputation: number;
};

type ContextEnvelope = {
  jsonrpc: string;
  method: string;
  params: {
    query: string;
    history: { agent: string; output: unknown }[];
    currentData: unknown;
    metadata: {
      caller: string;
      timestamp: string;
      targetAgent: string;
    };
  };
};

type WorkflowResult = {
  success?: boolean;
  workflow?: string[];
  error?: string;
  bestChoice?: { name: string; score: number };
  recommendations?: { name: string; score: number; reason: string }[];
  results?: { name: string; price?: number; valueScore?: number; priceCategory?: string; brand?: string; isDeal?: boolean }[];
  count?: number;
  isRealScraped?: boolean;
  total?: number;
  marketSummary?: {
    averagePrice: number;
    priceRange: { min: number; max: number };
    dealsFound: number;
    topValue: string;
  };
  analysisType?: string;
  reviewSummary?: { status: string; recommendationCount: number; confidence: number; timestamp: string };
};

const STEP_ORDER = ["trigger", "orchestrate", "research", "shopping", "pricing", "recommendation", "review"];

const getStepDetails = (step: string) => {
  switch (step) {
    case "trigger":
      return {
        title: "OPERATOR: PARSE INTENT",
        desc: "Ingesting the user's request and extracting the core goal, constraints, and desired outcome.",
        source: "User Interface",
        dest: "Planner",
        protocol: "JSON payload",
        status: "Intake",
      };
    case "orchestrate":
      return {
        title: "PLANNER: ROUTE TASKS",
        desc: "Selecting which specialist agents should collaborate to solve the request.",
        source: "Planner",
        dest: "Agent Registry",
        protocol: "Routing schema",
        status: "Planning",
      };
    case "research":
      return {
        title: "RESEARCH AGENT: GATHER CONTEXT",
        desc: "Collecting background information, definitions, and supporting signals to ground the workflow.",
        source: "Planner",
        dest: "Research Agent",
        protocol: "Context transfer",
        status: "Research",
      };
    case "shopping":
      return {
        title: "DISCOVERY AGENT: SEEK OPTIONS",
        desc: "Finding candidate solutions and relevant options that match the user's intent.",
        source: "Research Agent",
        dest: "Discovery Agent",
        protocol: "Task handoff",
        status: "Discovery",
      };
    case "pricing":
      return {
        title: "ANALYSIS AGENT: NORMALIZE INPUTS",
        desc: "Comparing results, normalizing signals, and preparing ranked outputs.",
        source: "Discovery Agent",
        dest: "Analysis Agent",
        protocol: "Structured context",
        status: "Analysis",
      };
    case "recommendation":
      return {
        title: "RANKING AGENT: DECIDE BEST MATCH",
        desc: "Scoring the candidates and selecting the best fit for the user.",
        source: "Analysis Agent",
        dest: "Ranking Agent",
        protocol: "Evaluation pass",
        status: "Ranking",
      };
    case "review":
      return {
        title: "REVIEW AGENT: REFINE OUTPUT",
        desc: "Checking the final result for consistency, clarity, and completeness.",
        source: "Ranking Agent",
        dest: "Review Agent",
        protocol: "Quality pass",
        status: "Review",
      };
    case "success":
      return {
        title: "WORKFLOW COMPLETED SUCCESSFULLY",
        desc: "All agents executed successfully and the collaboration graph returned a final answer.",
        source: "Pipeline Terminus",
        dest: "User Dashboard",
        protocol: "Success frame",
        status: "Complete",
      };
    case "error":
      return {
        title: "WORKFLOW STOPPED WITH AN ERROR",
        desc: "An execution error occurred. Inspect the logs and retry with a narrower prompt.",
        source: "Faulty Step",
        dest: "Error Stream",
        protocol: "Exception frame",
        status: "Halted",
      };
    default:
      return {
        title: "SYSTEM READY",
        desc: "Awaiting a user request to start orchestration.",
        source: "Idle",
        dest: "Idle",
        protocol: "Awaiting frame",
        status: "Idle",
      };
  }
};

export default function Home() {
  const [activeTab, setActiveTab] = useState<PanelTab>("workspace");
  const [query, setQuery] = useState("Build a collaborative agent system for a hackathon demo.");
  const [registerForm, setRegisterForm] = useState({
    name: "Research Agent",
    description: "Collects context and supporting information for a task.",
    endpoint: "/api/agents/discover",
    capabilities: "research,analysis,context",
    priority: "normal",
  });
  const [rateForm, setRateForm] = useState({
    agentId: "",
    score: "90",
    comment: "Clear output and strong collaboration quality.",
  });

  const [activeStep, setActiveStep] = useState<string>("idle");
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    "SYS_INIT: HERMES COLLABORATION PROTOCOL LOADED",
    "DIRECTIVE REQUIRED TO START A WORKFLOW...",
  ]);
  const [isConsoleRunning, setIsConsoleRunning] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showRateModal, setShowRateModal] = useState(false);
  const [showContextModal, setShowContextModal] = useState(false);
  const [contextEnvelope, setContextEnvelope] = useState<ContextEnvelope | null>(null);
  const [pipelineResult, setPipelineResult] = useState<WorkflowResult | null>(null);
  const [structuredPlanState, setStructuredPlanState] = useState<(string | string[])[] | null>(null);
  const [pricingData, setPricingData] = useState<WorkflowResult | null>(null);

  const [completedSteps, setCompletedSteps] = useState<CompletedStep[]>([]);
  const [pipelineElapsed, setPipelineElapsed] = useState(0);
  const [stepElapsed, setStepElapsed] = useState(0);

  const pipelineStartRef = useRef<number>(0);
  const stepStartRef = useRef<number>(0);
  const pipelineTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [simulatedLoad, setSimulatedLoad] = useState(14);
  const [simulatedQueue, setSimulatedQueue] = useState(3);
  const [simulatedThroughput, setSimulatedThroughput] = useState(92);

  const [registeredAgents, setRegisteredAgents] = useState<Agent[]>([]);
  const [isLoadingRegistry, setIsLoadingRegistry] = useState(false);

  const consoleEndRef = useRef<HTMLDivElement>(null);

  const defaultAgents: Agent[] = [
    {
      id: "research-agent",
      name: "Research Agent",
      description: "Collects background information and grounds the workflow.",
      endpoint: "/api/agents/discover",
      capabilities: ["research", "analysis", "context"],
      active: true,
      reputation: 96,
    },
    {
      id: "discovery-agent",
      name: "Discovery Agent",
      description: "Finds possible solutions and candidate options.",
      endpoint: "/api/agents/shopping",
      capabilities: ["discovery", "options", "search"],
      active: true,
      reputation: 93,
    },
    {
      id: "ranking-agent",
      name: "Ranking Agent",
      description: "Compares outputs and chooses the best result.",
      endpoint: "/api/agents/recommendation",
      capabilities: ["ranking", "comparison", "decision"],
      active: true,
      reputation: 98,
    },
  ];

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setConsoleLogs((prev) => [...prev, `[${time}] ${msg}`]);
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [consoleLogs]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSimulatedLoad((prev) => Math.max(10, Math.min(35, prev + Math.floor(Math.random() * 5) - 2)));
      setSimulatedQueue((prev) => Math.max(1, Math.min(12, prev + Math.floor(Math.random() * 3) - 1)));
      setSimulatedThroughput((prev) => Math.max(70, Math.min(99, prev + Math.floor(Math.random() * 5) - 2)));
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const fetchAgents = useCallback(async () => {
    setIsLoadingRegistry(true);
    try {
      const response = await fetch("/api/agents/list");
      const result = await response.json();

      if (result.agents && Array.isArray(result.agents) && result.agents.length > 0) {
        const mapped = result.agents.map((a: Agent, idx: number) => ({
          ...a,
          reputation: typeof a.reputation === "number" ? a.reputation : 90 + (idx % 3) * 3,
        }));
        setRegisteredAgents(mapped);
      } else {
        setRegisteredAgents(defaultAgents);
      }
    } catch (error) {
      console.warn("Could not read registry, using default local agents:", error);
      setRegisteredAgents(defaultAgents);
    } finally {
      setIsLoadingRegistry(false);
    }
  }, []);

  useEffect(() => {
    void fetchAgents();
  }, [fetchAgents]);

  const startPipelineTimer = useCallback(() => {
    pipelineStartRef.current = Date.now();
    if (pipelineTimerRef.current) clearInterval(pipelineTimerRef.current);
    pipelineTimerRef.current = setInterval(() => {
      setPipelineElapsed(Date.now() - pipelineStartRef.current);
    }, 100);
  }, []);

  const startStepTimer = useCallback(() => {
    stepStartRef.current = Date.now();
    if (stepTimerRef.current) clearInterval(stepTimerRef.current);
    stepTimerRef.current = setInterval(() => {
      setStepElapsed(Date.now() - stepStartRef.current);
    }, 100);
  }, []);

  const stopTimers = useCallback(() => {
    if (pipelineTimerRef.current) {
      clearInterval(pipelineTimerRef.current);
      pipelineTimerRef.current = null;
    }
    if (stepTimerRef.current) {
      clearInterval(stepTimerRef.current);
      stepTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopTimers();
  }, [stopTimers]);

  const handleRegisterAgent = async (e: FormEvent) => {
    e.preventDefault();

    try {
      const response = await fetch("/api/agents/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...registerForm,
          capabilities: registerForm.capabilities
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });

      if (!response.ok) {
        throw new Error("Agent registration failed");
      }

      addLog("[REGISTRY] Agent registered.");
      setShowRegisterModal(false);
      await fetchAgents();
    } catch (error) {
      addLog(`[ERROR] Registration failed: ${String(error)}`);
    }
  };

  const handleRateAgent = async (e: FormEvent) => {
    e.preventDefault();

    try {
      const response = await fetch("/api/agents/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          agentId: rateForm.agentId,
          score: Number(rateForm.score),
          comment: rateForm.comment,
        }),
      });

      if (!response.ok) {
        throw new Error("Rating submission failed");
      }

      addLog("[REVIEW] Agent feedback recorded.");
      setShowRateModal(false);
    } catch (error) {
      addLog(`[ERROR] Review failed: ${String(error)}`);
    }
  };

  const callSingleAgent = async (
    agentName: string,
    currentContext: unknown,
    queryStr: string,
    historySoFar: { agent: string; output: unknown }[]
  ) => {
    const contextObj: ContextEnvelope = {
      jsonrpc: "2.0",
      method: "context/transfer",
      params: {
        query: queryStr,
        history: historySoFar,
        currentData: currentContext,
        metadata: {
          caller: "Anymind Orchestrator",
          timestamp: new Date().toISOString(),
          targetAgent: agentName,
        },
      },
    };

    setContextEnvelope(contextObj);

    const callRes = await fetch("/api/call-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentName,
        input: contextObj.params,
      }),
    });

    if (!callRes.ok) {
      throw new Error(`Agent [${agentName}] failed execution`);
    }

    const result = await callRes.json();

    if (!result || (typeof result === "object" && "success" in result && result.success === false)) {
      throw new Error(result?.error || `Agent [${agentName}] returned unsuccessful status`);
    }

    return result;
  };

  const logStepResult = (step: string, result: any) => {
    if (step === "research-agent") {
      addLog(`[RESEARCH] Context gathered: ${result?.summary || "summarized"}`);
    } else if (step === "discovery-agent") {
      const names = (result?.results || []).map((r: any) => r.name).join(", ");
      addLog(`[DISCOVERY] Candidate options: ${names || "No options returned"}`);
    } else if (step === "analysis-agent") {
      const topValue = result?.marketSummary?.topValue || "Completed";
      addLog(`[ANALYSIS] Price intelligence done. Top value: ${topValue}`);
      // Capture pricing data for the final report
      if (result?.marketSummary || result?.results) {
        setPricingData(result as WorkflowResult);
      }
    } else if (step === "ranking-agent") {
      if (result?.bestChoice?.name) {
        addLog(`[RANKING] Best match selected: ${result.bestChoice.name}`);
      } else {
        addLog("[RANKING] Final ranking completed.");
      }
    } else if (step === "review-agent") {
      addLog("[REVIEW] Final quality pass completed.");
    }
  };

  const mergeParallelResults = (results: any[], agentNames: string[]) => {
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

      if (result?.results && Array.isArray(result.results)) {
        merged.results.push(...result.results);
      }
      if (result?.context && Array.isArray(result.context)) {
        merged.context.push(...result.context);
      }
    }

    merged.count = merged.results.length;
    return merged;
  };

  const runOrchestrator = async () => {
    if (isConsoleRunning) return;

    setIsConsoleRunning(true);
    setConsoleLogs([]);
    setPipelineResult(null);
    setPricingData(null);
    setContextEnvelope(null);
    setCompletedSteps([]);
    setPipelineElapsed(0);
    setStepElapsed(0);
    startPipelineTimer();

    addLog("INITIATING HERMES WORKFLOW...");
    addLog(`OPERATOR TARGET: "${query}"`);
    await sleep(500);

    try {
      setActiveStep("trigger");
      addLog("[PLANNER] Sending request to orchestrator...");
      const orchestrateRes = await fetch("/api/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: query }),
      });

      if (!orchestrateRes.ok) {
        throw new Error("Planner service failed");
      }

      const planData = await orchestrateRes.json();
      if (!planData.success || !planData.workflow) {
        throw new Error(planData.error || "Failed to generate workflow");
      }

      const workflow: string[] = planData.workflow;
      const structuredPlan: (string | string[])[] = planData.structuredPlan || workflow;
      const isParallel: boolean = planData.isParallel || false;

      setStructuredPlanState(structuredPlan);
      setActiveStep("orchestrate");
      if (isParallel) {
        const planDisplay = structuredPlan.map((s) => Array.isArray(s) ? `[${s.join(" ∥ ")}]` : s).join(" ➔ ");
        addLog(`[PLANNER] Parallel workflow compiled: ${planDisplay}`);
      } else {
        addLog(`[PLANNER] Workflow compiled: [${workflow.join(" ➔ ")}]`);
      }
      await sleep(700);

      let currentContext: unknown = query;
      const historySoFar: { agent: string; output: unknown }[] = [];

      for (const step of structuredPlan) {
        startStepTimer();

        if (Array.isArray(step)) {
          // ===== PARALLEL EXECUTION =====
          const parallelAgents = step;
          setActiveStep(parallelAgents[0]); // show first agent as active indicator
          await sleep(300);

          addLog(`[ORCHESTRATOR] ⚡ PARALLEL: Running [${parallelAgents.join(", ")}] concurrently`);

          const parallelPromises = parallelAgents.map((agentName) => {
            addLog(`[CONTEXT] Shared context passed to ${agentName.toUpperCase()}.`);
            return callSingleAgent(agentName, currentContext, query, historySoFar);
          });

          const results = await Promise.all(parallelPromises);

          // Log each parallel result
          for (let i = 0; i < parallelAgents.length; i++) {
            logStepResult(parallelAgents[i], results[i]);
            historySoFar.push({ agent: parallelAgents[i], output: results[i] });
          }

          // Merge parallel results
          currentContext = mergeParallelResults(results, parallelAgents);
          addLog(`[ORCHESTRATOR] ⚡ Parallel group merged. Combined ${(currentContext as any).count || 0} results.`);

          const stepMs = Date.now() - stepStartRef.current;
          const payloadSize = JSON.stringify(currentContext).length;

          // Record completed steps for each parallel agent
          for (const agentName of parallelAgents) {
            setCompletedSteps((prev) => [
              ...prev,
              {
                id: agentName,
                title: `${getStepDetails(agentName === "research-agent" ? "research" : "shopping").title} (∥)`,
                elapsedMs: stepMs,
                status: "done",
                payloadSizeBytes: Math.round(payloadSize / parallelAgents.length),
              },
            ]);
          }

        } else {
          // ===== SEQUENTIAL EXECUTION =====
          const stepId = step === "analysis-agent" ? "pricing" :
            step === "ranking-agent" ? "recommendation" :
              step === "review-agent" ? "review" :
                step === "research-agent" ? "research" :
                  step === "discovery-agent" ? "shopping" : step;

          setActiveStep(stepId);
          await sleep(500);

          addLog(`[ORCHESTRATOR] Delegating task to ${step.toUpperCase()}`);
          addLog(`[CONTEXT] Shared context passed to ${step.toUpperCase()}.`);
          await sleep(400);

          currentContext = await callSingleAgent(step, currentContext, query, historySoFar);
          logStepResult(step, currentContext);
          historySoFar.push({ agent: step, output: currentContext });

          const stepMs = Date.now() - stepStartRef.current;
          const payloadSize = JSON.stringify(currentContext).length;
          setCompletedSteps((prev) => [
            ...prev,
            {
              id: stepId,
              title: getStepDetails(stepId).title,
              elapsedMs: stepMs,
              status: "done",
              payloadSizeBytes: payloadSize,
            },
          ]);
        }

        await sleep(500);
      }

      setActiveStep("success");
      setPipelineResult(currentContext as WorkflowResult);
      stopTimers();
      addLog("[SYS_ENGINE] WORKFLOW EXECUTION SUCCESSFUL.");
    } catch (error) {
      addLog(`[ERROR] Workflow execution failed: ${String(error)}`);
      setActiveStep("error");
      stopTimers();
    } finally {
      setIsConsoleRunning(false);
    }
  };

  return (
    <main className="min-h-screen h-screen flex flex-col bg-transparent text-[#d1d5db] font-sans   overflow-hidden select-none">
      <header className="h-16 border-b border-white/10 glass-panel !border-x-0 !border-t-0 !rounded-none backdrop-blur-md px-6 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-4">
          <div className="relative h-6 w-6 bg-primary/10 border border-primary/30 flex items-center justify-center font-medium text-slate-300 tracking-wide text-[10px] text-primary font-bold rounded-xl">
            A
            <span className="absolute -top-0.5 -left-0.5 w-1 h-1 bg-primary" />
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-sm tracking-widest text-white leading-none">
              ANYMIND
            </h1>
            <p className="text-[10px] text-slate-500 uppercase tracking-[0.25em] mt-1">
              Multi-agent collaboration
            </p>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-6 font-medium text-slate-300 tracking-wide text-[10px]">
          <div className="flex flex-col text-right">
            <span className="text-slate-500 uppercase text-[8px]">WORKFLOWS</span>
            <span className="text-white font-medium">#{completedSteps.length}</span>
          </div>
          <div className="h-6 w-px bg-white/5" />
          <div className="flex flex-col text-right">
            <span className="text-slate-500 uppercase text-[8px]">AGENTS</span>
            <span className="text-secondary font-bold">{registeredAgents.length || 0} REGISTERED</span>
          </div>
          <div className="h-6 w-px bg-white/5" />
          <div className="flex flex-col text-right">
            <span className="text-slate-500 uppercase text-[8px]">SUCCESS RATE</span>
            <span className="text-success font-medium">{simulatedLoad}%</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowRegisterModal(true)}
            className="btn-primary px-6 py-2.5 text-xs"
          >
            REGISTER AGENT
          </button>
          <button
            onClick={runOrchestrator}
            disabled={isConsoleRunning}
            className="border border-secondary/40 hover:border-secondary bg-white/5 hover:bg-white/5/85 text-secondary hover:text-white transition-all duration-200 px-4 py-2 font-medium text-slate-300 tracking-wide text-xs font-bold tracking-wider rounded-xl cursor-pointer"
          >
            {isConsoleRunning ? "RUNNING..." : "EXECUTE WORKFLOW"}
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        <aside className="w-64 border-r border-white/10 bg-[#111315]/45 backdrop-blur-md p-4 flex flex-col justify-between shrink-0 z-20 font-medium text-slate-300 tracking-wide">
          <div className="space-y-6">
            <div className="pb-3 border-b border-white/10">
              <span className="text-[10px] text-slate-500 tracking-widest block uppercase font-bold">TACTICAL CONTROLS</span>
            </div>

            <nav className="flex flex-col gap-2">
              <button
                onClick={() => setActiveTab("workspace")}
                className={`w-full py-2.5 px-3.5 flex items-center gap-3 transition-all duration-200 cursor-pointer text-left rounded-xl ${activeTab === "workspace"
                  ? "bg-white/5 text-primary font-bold border-l-2 border-primary"
                  : "text-slate-200 hover:bg-white/5/30 hover:text-white border-l-2 border-transparent"
                  }`}
              >
                <span className="text-[10px] text-slate-600">01 /</span>
                <span className="text-xs font-bold tracking-widest uppercase">WORKSPACE</span>
              </button>

              <button
                onClick={() => setActiveTab("workforce")}
                className={`w-full py-2.5 px-3.5 flex items-center gap-3 transition-all duration-200 cursor-pointer text-left rounded-xl ${activeTab === "workforce"
                  ? "bg-white/5 text-primary font-bold border-l-2 border-primary"
                  : "text-slate-200 hover:bg-white/5/30 hover:text-white border-l-2 border-transparent"
                  }`}
              >
                <span className="text-[10px] text-slate-600">02 /</span>
                <span className="text-xs font-bold tracking-widest uppercase">AGENT DIRECTORY</span>
              </button>

              <button
                onClick={() => setActiveTab("settings")}
                className={`w-full py-2.5 px-3.5 flex items-center gap-3 transition-all duration-200 cursor-pointer text-left rounded-xl ${activeTab === "settings"
                  ? "bg-white/5 text-primary font-bold border-l-2 border-primary"
                  : "text-slate-200 hover:bg-white/5/30 hover:text-white border-l-2 border-transparent"
                  }`}
              >
                <span className="text-[10px] text-slate-600">03 /</span>
                <span className="text-xs font-bold tracking-widest uppercase">SYSTEM SPECS</span>
              </button>
            </nav>
          </div>

          <div className="space-y-4 pt-4 border-t border-white/10 text-[10px] text-slate-500 uppercase">
            <div className="flex items-center justify-between">
              <span>NETWORK LOAD</span>
              <span className="text-white font-medium">{simulatedLoad}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span>QUEUE</span>
              <span className="text-white font-medium">{simulatedQueue}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>THROUGHPUT</span>
              <span className="text-white font-medium">{simulatedThroughput}%</span>
            </div>
            <div className="h-1 bg-white/5 w-full rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all duration-1000" style={{ width: `${simulatedLoad}%` }} />
            </div>
          </div>
        </aside>

        <div className="flex-1 overflow-y-auto p-6 relative">
          {activeTab === "workspace" && (
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                <div className="glass-panel p-6 flex flex-col gap-6 h-auto">
                  <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 bg-primary rounded-full" />
                      <h2 className="font-heading font-bold text-xs tracking-wider text-white uppercase">
                        MISSION CONTROL
                      </h2>
                    </div>
                    <span className="font-medium text-slate-300 tracking-wide text-[9px] text-slate-500">ORCHESTRATION CONSOLE</span>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-medium text-slate-300 tracking-wide text-[9px] tracking-wider text-slate-500 uppercase">TASK OBJECTIVE</label>
                      <textarea
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        rows={3}
                        placeholder="Describe the goal you want the agents to solve..."
                        className="w-full bg-[#0d0e10]/80 border border-white/10 rounded-sm p-3 font-medium text-slate-300 tracking-wide text-xs text-slate-300 focus:outline-none focus:border-primary/50 transition-all resize-none"
                      />
                    </div>

                    <button
                      onClick={runOrchestrator}
                      disabled={isConsoleRunning}
                      className="w-full font-medium text-slate-300 tracking-wide font-bold tracking-widest text-xs py-3 btn-primary"
                    >
                      {isConsoleRunning ? "SEQUENCING FLOW..." : "LAUNCH COLLABORATION"}
                    </button>
                  </div>

                  <div className="flex-1 flex flex-col min-h-[260px] bg-black/40 border border-white/10 rounded-sm p-4 font-medium text-slate-300 tracking-wide text-xs leading-6">
                    <div className="flex items-center justify-between text-slate-500 pb-2 border-b border-white/10 mb-2 text-[10px]">
                      <span>AGENT COLLABORATION FEED</span>
                      <div className="flex items-center gap-3">
                        {contextEnvelope && (
                          <button
                            onClick={() => setShowContextModal(true)}
                            className="text-secondary hover:text-white transition-colors cursor-pointer border-none bg-transparent font-medium text-slate-300 tracking-wide uppercase font-bold text-[9px]"
                          >
                            [INSPECT CONTEXT]
                          </button>
                        )}
                        <span className={isConsoleRunning ? "animate-pulse text-primary" : "text-slate-600"}>
                          {isConsoleRunning ? "BUSY" : "IDLE"}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 overflow-auto max-h-[280px] space-y-1.5 pr-1 text-[11px]">
                      {consoleLogs.map((log, index) => {
                        let color = "text-slate-400";
                        if (log.includes("[ERROR]")) color = "text-rose-400";
                        else if (log.includes("SUCCESS")) color = "text-success font-bold";
                        else if (log.includes("ORCHESTRATOR")) color = "text-secondary font-semibold";
                        else if (log.includes("CONTEXT")) color = "text-primary";
                        return (
                          <div key={index} className={`whitespace-pre-wrap ${color}`}>
                            {log}
                          </div>
                        );
                      })}
                      <div ref={consoleEndRef} />
                    </div>

                    <div className="border-t border-white/10 pt-2 mt-2 flex items-center gap-1.5 text-primary text-[10px]">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                      <span>AWAITING DIRECTIVES</span>
                      <span className="border-r border-primary h-3 animate-ping caret-blink pl-0.5" />
                    </div>
                  </div>
                </div>

                <div className="glass-panel p-6 flex flex-col gap-6  p-6 flex flex-col gap-6 h-auto">
                  {/* n8n-style Agent Flow Visualization */}
                  <div className="bg-white/5 border border-white/10 rounded-xl p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-white font-bold text-lg">
                        Agent Flow Graph
                      </h3>

                      <span className="font-medium text-slate-300 tracking-wide text-sm text-slate-400 uppercase">
                        {isConsoleRunning ? "⚡ EXECUTING" : activeStep === "success" ? "✓ COMPLETE" : activeStep === "error" ? "✗ ERROR" : "IDLE"}
                      </span>
                    </div>

                    <FlowGraph
                      activeStep={activeStep}
                      completedSteps={completedSteps}
                      isRunning={isConsoleRunning}
                      structuredPlan={structuredPlanState}
                      stepElapsed={stepElapsed}
                    />
                  </div>
                </div>

                <div className="glass-panel p-6 flex flex-col gap-6 h-auto xl:col-span-2">
                  {/* Pipeline Stats (Replaces the old header stats) */}
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 bg-secondary rounded-full" />
                      <h2 className="font-heading font-bold text-xs tracking-wider text-white uppercase">
                        EXECUTION PIPELINE
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 font-medium text-slate-300 tracking-wide text-[9px]">
                      {isConsoleRunning && (
                        <span className="text-primary animate-pulse font-bold">
                          ⏱ {(pipelineElapsed / 1000).toFixed(1)}s
                        </span>
                      )}
                      {!isConsoleRunning && pipelineElapsed > 0 && (
                        <span className="text-success font-bold">
                          ✓ {(pipelineElapsed / 1000).toFixed(1)}s TOTAL
                        </span>
                      )}
                      <span className="text-slate-500">DYNAMIC FLOW</span>
                    </div>
                  </div>

                  {(isConsoleRunning || completedSteps.length > 0) && (
                    <div className="mb-4 space-y-1.5">
                      <div className="flex items-center justify-between font-medium text-slate-300 tracking-wide text-[9px] uppercase">
                        <span className="text-slate-500">
                          PIPELINE PROGRESS: <span className="text-white font-bold">{completedSteps.length}/{Math.max(1, structuredPlanState ? structuredPlanState.flat().length : 5)}</span> STEPS COMPLETE
                        </span>
                        <span className={`font-bold ${activeStep === "success" ? "text-success" : activeStep === "error" ? "text-rose-400" : "text-primary"}`}>
                          {activeStep === "success" ? "NOMINAL" : activeStep === "error" ? "FAULTED" : isConsoleRunning ? "EXECUTING" : "READY"}
                        </span>
                      </div>
                      <div className="h-1.5 bg-transparent border border-white/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-700 ease-out rounded-full ${activeStep === "success" ? "bg-success" : activeStep === "error" ? "bg-rose-500" : "bg-primary"}`}
                          style={{ width: `${activeStep === "success" ? 100 : Math.round((completedSteps.length / Math.max(1, structuredPlanState ? structuredPlanState.flat().length : 5)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className={`grid gap-4 ${completedSteps.length > 0 ? "grid-cols-[1fr_200px]" : "grid-cols-1"}`}>
                    <div className="bg-transparent/60 border border-white/10 rounded-sm flex flex-col items-center justify-center p-6 relative overflow-hidden min-h-[340px]">
                      <div className="relative z-10 w-full flex flex-col items-center gap-3 max-w-sm">
                        {(() => {
                          const workflowSteps = ["trigger", "orchestrate", "research", "shopping", "pricing", "recommendation", "review"];
                          const nodeLabels: Record<string, [string, string]> = {
                            trigger: ["STEP 01 / OPERATOR", "USER_QUERY_PARSE"],
                            orchestrate: ["STEP 02 / PLANNER", "INTELLIGENT_ROUTING"],
                            research: ["STEP 03 / RESEARCH", "CONTEXT_GATHERER"],
                            shopping: ["STEP 04 / DISCOVERY", "OPTION_SEEKER"],
                            pricing: ["STEP 05 / ANALYSIS", "COMPARISON_ENGINE"],
                            recommendation: ["STEP 06 / RANKING", "BEST_MATCH_SELECT"],
                            review: ["STEP 07 / REVIEW", "QUALITY_PASS"],
                          };
                          const nodeColors: Record<string, string> = {
                            trigger: "tac-orange",
                            orchestrate: "tac-orange",
                            research: "tac-green",
                            shopping: "tac-blue",
                            pricing: "tac-orange",
                            recommendation: "tac-green",
                            review: "tac-blue",
                          };
                          const colorClasses: Record<string, { border: string; text: string; bg: string }> = {
                            "tac-orange": { border: "border-primary", text: "text-primary", bg: "bg-primary" },
                            "tac-green": { border: "border-success", text: "text-success", bg: "bg-success" },
                            "tac-blue": { border: "border-secondary", text: "text-secondary", bg: "bg-secondary" },
                          };

                          const isDone = (id: string) => completedSteps.some((s) => s.id === id);
                          const isActive = (id: string) => activeStep === id;

                          return workflowSteps.map((id, idx) => {
                            const [label, sub] = nodeLabels[id];
                            const col = nodeColors[id];
                            const cc = colorClasses[col];
                            const done = isDone(id);
                            const active = isActive(id);

                            return (
                              <div key={id}>
                                {idx > 0 && (
                                  <div className="h-6 w-px border-l border-dashed border-white/20 relative mx-auto mb-1 overflow-visible">
                                    {active && <span className={`absolute -top-0 -left-[2.5px] h-2 w-2 ${cc.bg} rounded-full animate-bounce shadow-lg`} style={{ boxShadow: `0 0 8px 2px currentColor` }} />}
                                    {done && <span className="absolute -top-0 -left-[2.5px] h-1.5 w-1.5 bg-success rounded-full opacity-60" />}
                                  </div>
                                )}

                                <div
                                  className={`w-full py-2 px-4 border text-center transition-all duration-300 glass-panel overflow-hidden hover:bg-white/5 relative ${active
                                    ? `${cc.border} ${cc.text} font-bold animate-pulse shadow-[0_0_24px_4px_rgba(139,92,246,0.45)] border-primary scale-[1.03] transition-transform`
                                    : done
                                      ? "border-success/50 text-success bg-success/5 shadow-[0_0_8px_1px_rgba(34,197,94,0.2)]"
                                      : "border-white/10 text-slate-400"
                                    }`}
                                >
                                  <span
                                    className={`absolute top-1 right-2 font-medium text-slate-300 tracking-wide text-[7px] tracking-widest uppercase font-bold ${active ? `${cc.text} animate-pulse` : done ? "text-success" : "text-slate-600"
                                      }`}
                                  >
                                    {active ? "● ACTIVE" : done ? "✓ DONE" : "○ IDLE"}
                                  </span>

                                  <span className="font-medium text-slate-300 tracking-wide text-[9px] tracking-widest block uppercase text-slate-500">{label}</span>
                                  <span className="text-[10px]">{sub}</span>

                                  {active && isConsoleRunning && (
                                    <span className={`block mt-0.5 text-[8px] ${cc.text} font-bold animate-pulse`}>
                                      ⏱ {(stepElapsed / 1000).toFixed(1)}s
                                    </span>
                                  )}

                                  {done && !active && (() => {
                                    const cs = completedSteps.find((s) => s.id === id);
                                    return cs ? (
                                      <span className="block mt-0.5 text-[8px] text-success/70">
                                        ✓ {(cs.elapsedMs / 1000).toFixed(1)}s
                                      </span>
                                    ) : null;
                                  })()}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>

                    {completedSteps.length > 0 && (
                      <div className="bg-transparent/40 border border-white/10 rounded-sm p-3 font-medium text-slate-300 tracking-wide text-[9px] space-y-0 overflow-y-auto max-h-[340px]">
                        <div className="text-slate-500 text-[8px] tracking-widest uppercase font-bold pb-2 border-b border-white/10 mb-2">
                          EXECUTION TIMELINE
                        </div>
                        {completedSteps.map((cs, idx) => (
                          <div key={cs.id} className="flex gap-2 py-1.5 border-b border-white/10 last:border-0">
                            <div className="flex flex-col items-center pt-0.5">
                              <span className="h-2 w-2 rounded-full bg-success border border-success/40 flex-shrink-0" />
                              {idx < completedSteps.length - 1 && <div className="w-px flex-1 bg-success/20 mt-0.5" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-white font-bold uppercase truncate text-[8px]">{cs.id}</div>
                              <div className="text-slate-500 text-[7px] space-x-2">
                                <span className="text-success">{(cs.elapsedMs / 1000).toFixed(1)}s</span>
                                <span>•</span>
                                <span>{(cs.payloadSizeBytes / 1024).toFixed(1)}KB</span>
                              </div>
                            </div>
                          </div>
                        ))}

                        {activeStep === "success" && (
                          <div className="mt-2 pt-2 border-t border-success/20 text-success">
                            <div className="font-bold text-[8px] uppercase">TOTAL PIPELINE</div>
                            <div className="text-[7px] space-x-2">
                              <span>{(pipelineElapsed / 1000).toFixed(1)}s</span>
                              <span>•</span>
                              <span>{completedSteps.length} STEPS</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {(() => {
                    const stepInfo = getStepDetails(activeStep);
                    return (
                      <div className="mt-4 bg-white/5 border border-white/10 p-4 rounded-sm font-medium text-slate-300 tracking-wide text-xs space-y-2.5">
                        <div className="flex items-center justify-between border-b border-white/10 pb-1.5 text-primary font-bold uppercase tracking-wider text-[10px]">
                          <span>{stepInfo.title}</span>
                          <div className="flex items-center gap-3">
                            {isConsoleRunning && (
                              <span className="text-primary text-[8px] animate-pulse font-normal">
                                STEP: {(stepElapsed / 1000).toFixed(1)}s
                              </span>
                            )}
                            <span className="text-slate-500 font-normal text-[8px]">{stepInfo.status}</span>
                          </div>
                        </div>
                        <p className="text-slate-300 font-sans text-[11px] leading-relaxed">
                          {stepInfo.desc}
                        </p>
                        <div className="grid grid-cols-2 gap-4 text-[9px] text-slate-500 pt-1 border-t border-white/10 uppercase font-medium text-slate-300 tracking-wide">
                          <div>SOURCE: <span className="text-white">{stepInfo.source}</span></div>
                          <div>DESTINATION: <span className="text-white">{stepInfo.dest}</span></div>
                          <div>PROTOCOL: <span className="text-secondary font-bold">{stepInfo.protocol}</span></div>
                          <div>PAYLOAD:
                            <span className="text-success font-bold ml-1">
                              {contextEnvelope ? `${(JSON.stringify(contextEnvelope).length / 1024).toFixed(1)}KB` : "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 font-medium text-slate-300 tracking-wide text-[10px] text-slate-500">
                    <div className="flex items-center gap-2">
                      ACTIVE STEP: <span className="text-primary font-bold uppercase">{activeStep}</span>
                      {isConsoleRunning && <span className="h-1 w-1 rounded-full bg-primary animate-ping" />}
                    </div>
                    <div className="flex gap-4">
                      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> PLAN</span>
                      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-success" /> DISCOVER</span>
                      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-secondary" /> RANK</span>
                    </div>
                  </div>
                </div>
              </div>

              {pipelineResult && (
                <div className="glass-panel p-6 flex flex-col gap-6  p-6 border border-white/10 font-medium text-slate-300 tracking-wide mt-6">
                  <div className="border-b border-white/10 pb-3 flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 bg-primary rounded-full" />
                      <h2 className="font-heading font-bold text-xs tracking-wider text-white uppercase">
                        DECISION ANALYTICS REPORT
                      </h2>
                    </div>
                    <span className="text-[9px] text-slate-500">TASK SUCCESS // EVALUATION COMPLETE</span>
                  </div>

                  {/* Market Intelligence / Pricing Summary */}
                  {(pipelineResult.marketSummary || pricingData?.marketSummary) && (() => {
                    const ms = pipelineResult.marketSummary || pricingData!.marketSummary!;
                    console.log("MS: ", ms)
                    return (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                        <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-4">
                          <span className="text-slate-500 text-[8px] tracking-widest block uppercase">AVG PRICE</span>
                          <span className="text-amber-400 font-bold text-lg block mt-1">
                            ${ms.averagePrice.toFixed(0)}
                          </span>
                        </div>
                        <div className="bg-cyan-500/5 border border-cyan-500/20 rounded-xl p-4">
                          <span className="text-slate-500 text-[8px] tracking-widest block uppercase">PRICE RANGE</span>
                          <span className="text-cyan-400 font-bold text-sm block mt-1">
                            ${ms.priceRange.min.toFixed(0)} – ${ms.priceRange.max.toFixed(0)}
                          </span>
                        </div>
                        <div className="bg-green-500/5 border border-green-500/20 rounded-xl p-4">
                          <span className="text-slate-500 text-[8px] tracking-widest block uppercase">DEALS FOUND</span>
                          <span className="text-green-400 font-bold text-lg block mt-1">
                            {ms.dealsFound}
                          </span>
                        </div>
                        <div className="bg-purple-500/5 border border-purple-500/20 rounded-xl p-4">
                          <span className="text-slate-500 text-[8px] tracking-widest block uppercase">TOP VALUE</span>
                          <span className="text-purple-400 font-bold text-sm block mt-1 truncate">
                            {ms.topValue}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Product Results with Pricing */}
                  {(() => {
                    const priceResults = pricingData?.results || pipelineResult.results;
                    const hasPricing = priceResults && priceResults.length > 0 && priceResults[0]?.price !== undefined;
                    if (!hasPricing) return null;
                    return (
                      <div className="mb-4">
                        <div className="flex items-center gap-2 mb-3">
                          <span className="h-1.5 w-1.5 bg-amber-400 rounded-full" />
                          <h3 className="font-heading font-bold text-[10px] tracking-wider text-white uppercase">
                            PRICE INTELLIGENCE
                          </h3>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead>
                              <tr className="border-b border-white/10 text-slate-500">
                                <th className="pb-2 font-bold uppercase tracking-wider">PRODUCT</th>
                                <th className="pb-2 font-bold uppercase tracking-wider">BRAND</th>
                                <th className="pb-2 font-bold uppercase tracking-wider text-right">PRICE</th>
                                <th className="pb-2 font-bold uppercase tracking-wider text-right">VALUE</th>
                                <th className="pb-2 font-bold uppercase tracking-wider text-center">CATEGORY</th>
                                <th className="pb-2 font-bold uppercase tracking-wider text-center">DEAL</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {priceResults!.map((item, idx) => (
                                <tr key={idx} className="hover:bg-white/5">
                                  <td className="py-2.5 text-white font-medium">{item.name}</td>
                                  <td className="py-2.5 text-slate-400">{item.brand || "—"}</td>
                                  <td className="py-2.5 text-right font-bold text-amber-400">
                                    {item.price ? `$${item.price.toFixed(0)}` : "—"}
                                  </td>
                                  <td className="py-2.5 text-right font-bold text-primary">
                                    {item.valueScore ? `${Math.round(item.valueScore * 100)}%` : "—"}
                                  </td>
                                  <td className="py-2.5 text-center">
                                    <span className={`text-[9px] px-2 py-0.5 rounded-full border ${item.priceCategory === "budget" ? "text-green-400 border-green-400/30 bg-green-400/5" :
                                        item.priceCategory === "premium" ? "text-amber-400 border-amber-400/30 bg-amber-400/5" :
                                          "text-slate-400 border-slate-400/30 bg-slate-400/5"
                                      }`}>
                                      {item.priceCategory?.toUpperCase() || "—"}
                                    </span>
                                  </td>
                                  <td className="py-2.5 text-center">
                                    {item.isDeal ? <span className="text-green-400 font-bold">🔥 YES</span> : <span className="text-slate-600">—</span>}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-6">
                    <div className="bg-transparent p-4 border border-white/10 flex flex-col justify-between rounded-xl">
                      <div>
                        <span className="text-slate-500 text-[8px] tracking-widest block uppercase">BEST CHOICE TARGET</span>
                        <span className="text-sm font-heading font-bold text-white uppercase mt-1 block">
                          {pipelineResult.bestChoice?.name || "N/A"}
                        </span>
                      </div>
                      <div className="mt-4 pt-4 border-t border-white/10">
                        <span className="text-slate-500 text-[8px] tracking-widest block uppercase">CONFIDENCE FACTOR</span>
                        <span className="text-success font-bold text-lg">
                          {pipelineResult.bestChoice ? `${Math.round(pipelineResult.bestChoice.score * 100)}%` : "N/A"}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-500">
                            <th className="pb-2 font-bold uppercase tracking-wider">CANDIDATE AGENT</th>
                            <th className="pb-2 font-bold uppercase tracking-wider text-right">SCORE</th>
                            <th className="pb-2 font-bold uppercase tracking-wider pl-4">EVALUATION SUMMARY</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {pipelineResult.recommendations?.map((item, idx) => (
                            <tr key={idx} className="hover:bg-white/5">
                              <td className="py-2.5 text-white font-medium uppercase">{item.name}</td>
                              <td className="py-2.5 text-right font-bold text-primary">
                                {Math.round(item.score * 100)}%
                              </td>
                              <td className="py-2.5 pl-4 text-slate-400 font-sans text-[10px]">{item.reason}</td>
                            </tr>
                          ))}
                          {!pipelineResult.recommendations?.length && (
                            <tr>
                              <td className="py-2.5 text-slate-400" colSpan={3}>
                                No recommendation table returned.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "workforce" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-primary rounded-full" />
                  <h2 className="font-heading font-bold text-sm tracking-widest text-white uppercase">
                    AGENT DIRECTORY
                  </h2>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => void fetchAgents()}
                    className="border border-secondary/40 hover:border-secondary bg-white/5 text-secondary hover:text-white transition-all px-4 py-2 font-medium text-slate-300 tracking-wide text-xs font-bold tracking-wider rounded-xl cursor-pointer"
                  >
                    {isLoadingRegistry ? "SYNCING..." : "SYNC REGISTRY"}
                  </button>
                  <button
                    onClick={() => {
                      setShowRateModal(true);
                      if (registeredAgents[0]) {
                        setRateForm((prev) => ({ ...prev, agentId: registeredAgents[0].id }));
                      }
                    }}
                    className="border border-secondary/40 hover:border-secondary bg-white/5 text-secondary hover:text-white transition-all px-4 py-2 font-medium text-slate-300 tracking-wide text-xs font-bold tracking-wider rounded-xl cursor-pointer"
                  >
                    RATE AGENT
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {registeredAgents.map((agent) => (
                  <div key={agent.id} className="glass-panel p-6 flex flex-col gap-6 p-6 flex flex-col justify-between min-h-[300px] border border-white/10">
                    <div>
                      <div className="flex items-start justify-between border-b border-white/10 pb-3 mb-4">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 border border-white/10 bg-[#0d0e10]/80 rounded-sm flex items-center justify-center font-medium text-slate-300 tracking-wide text-xs text-secondary">
                            {agent.capabilities[0]?.slice(0, 2).toUpperCase() || "AG"}
                          </div>
                          <div>
                            <h3 className="font-heading font-bold text-xs text-white uppercase">{agent.name}</h3>
                            <span className="font-medium text-slate-300 tracking-wide text-[9px] text-slate-500 uppercase block">
                              AGENT ID: {agent.id}
                            </span>
                          </div>
                        </div>
                        <div className="bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-sm font-medium text-slate-300 tracking-wide text-[10px] text-primary font-bold">
                          XP: {agent.reputation}%
                        </div>
                      </div>

                      <p className="font-sans text-[11px] text-slate-400 min-h-[44px] leading-5 mb-4">
                        {agent.description}
                      </p>

                      <div className="mb-4">
                        <span className="font-medium text-slate-300 tracking-wide text-[8px] tracking-widest text-slate-500 block mb-2 font-bold uppercase">
                          CAPABILITY SCHEMAS
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {agent.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="bg-white/5 border border-white/10 px-2.5 py-0.5 rounded-sm font-medium text-slate-300 tracking-wide text-[9px] text-slate-300 tracking-wide"
                            >
                              {cap.toUpperCase()}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-white/10 pt-4 mt-2 flex items-center justify-between font-medium text-slate-300 tracking-wide text-[10px] uppercase">
                      <div className={agent.active ? "text-success font-bold" : "text-slate-500"}>
                        STATUS: {agent.active ? "ACTIVE" : "INACTIVE"}
                      </div>
                      <button
                        className="border border-primary/30 hover:bg-primary text-primary hover:text-black transition-all px-3.5 py-1.5 font-medium text-slate-300 tracking-wide text-[9px] font-bold tracking-widest rounded-xl cursor-pointer"
                        onClick={() => {
                          setRateForm((prev) => ({ ...prev, agentId: agent.id }));
                          setShowRateModal(true);
                        }}
                      >
                        RATE AGENT
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "settings" && (
            <div className="glass-panel p-6 flex flex-col gap-6 p-6 border border-white/10 max-w-4xl space-y-6">
              <div className="border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 bg-secondary rounded-full" />
                  <h2 className="font-heading font-bold text-sm tracking-widest text-white uppercase">
                    SYSTEM SPECIFICATIONS
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 font-medium text-slate-300 tracking-wide text-xs">
                <div className="space-y-4">
                  <h3 className="font-heading font-bold text-xs tracking-wider text-slate-300 uppercase">
                    Registry Overview
                  </h3>
                  <div className="space-y-3 bg-black/30 border border-white/10 p-4 rounded-sm">
                    <div>
                      <span className="text-slate-500 block text-[9px] uppercase">Registry Endpoint</span>
                      <span className="text-white block mt-0.5 text-[10px]">/api/agents/list</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[9px] uppercase">Register Endpoint</span>
                      <span className="text-white block mt-0.5 text-[10px]">/api/agents/register</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[9px] uppercase">Review Endpoint</span>
                      <span className="text-white block mt-0.5 text-[10px]">/api/agents/review</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-heading font-bold text-xs tracking-wider text-slate-300 uppercase">
                    Operational Thresholds
                  </h3>
                  <div className="space-y-4 bg-black/30 border border-white/10 p-4 rounded-sm">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500 uppercase">TASK TIMEOUT THRESHOLD</span>
                        <span className="text-primary">3000 MS</span>
                      </div>
                      <input type="range" className="w-full accent-tac-orange bg-white/5" min="1000" max="10000" defaultValue="3000" disabled />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500 uppercase">CONFIDENCE CEILING</span>
                        <span className="text-secondary">85%</span>
                      </div>
                      <input type="range" className="w-full accent-tac-blue bg-white/5" min="50" max="99" defaultValue="85" disabled />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500 uppercase">CONCURRENT STEPS LIMIT</span>
                        <span className="text-success">5 ACTIVE</span>
                      </div>
                      <input type="range" className="w-full accent-tac-green bg-white/5" min="1" max="10" defaultValue="5" disabled />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {showRegisterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleRegisterAgent} className="w-full max-w-md border border-white/10 bg-[#111315] p-6 rounded-sm font-sans space-y-4 glass-panel p-6 flex flex-col gap-6">
            <h3 className="font-heading font-bold text-sm text-white mb-2 text-center tracking-widest uppercase">
              REGISTER AGENT
            </h3>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">AGENT NAME</label>
              <input
                type="text"
                required
                value={registerForm.name}
                onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">CAPABILITIES (comma list)</label>
              <input
                type="text"
                required
                value={registerForm.capabilities}
                onChange={(e) => setRegisterForm({ ...registerForm, capabilities: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">ENDPOINT</label>
              <input
                type="text"
                required
                value={registerForm.endpoint}
                onChange={(e) => setRegisterForm({ ...registerForm, endpoint: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">PRIORITY</label>
              <input
                type="text"
                required
                value={registerForm.priority}
                onChange={(e) => setRegisterForm({ ...registerForm, priority: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">DESCRIPTION</label>
              <textarea
                required
                value={registerForm.description}
                onChange={(e) => setRegisterForm({ ...registerForm, description: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50 resize-none"
                rows={3}
              />
            </div>

            <div className="pt-2 flex gap-4 font-medium text-slate-300 tracking-wide">
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="flex-1 py-2.5 border border-white/10 bg-white/5 hover:bg-slate-900 text-slate-300 hover:text-white transition-all text-xs font-bold tracking-wider rounded-xl cursor-pointer"
              >
                ABORT
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-primary hover:bg-primary/85 text-black font-bold text-xs rounded-xl cursor-pointer border-none transition-all"
              >
                COMMIT
              </button>
            </div>
          </form>
        </div>
      )}

      {showRateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleRateAgent} className="w-full max-w-md border border-white/10 bg-[#111315] p-6 rounded-sm font-sans space-y-4 glass-panel p-6 flex flex-col gap-6">
            <h3 className="font-heading font-bold text-sm text-white mb-2 text-center tracking-widest uppercase">
              RECORD FEEDBACK
            </h3>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">TARGET AGENT ID</label>
              <input
                type="text"
                required
                placeholder="Agent ID"
                value={rateForm.agentId}
                onChange={(e) => setRateForm({ ...rateForm, agentId: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">SCORE (1-100)</label>
              <input
                type="number"
                min="1"
                max="100"
                required
                value={rateForm.score}
                onChange={(e) => setRateForm({ ...rateForm, score: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="flex flex-col gap-1.5 font-medium text-slate-300 tracking-wide text-xs">
              <label className="text-[9px] text-slate-500 uppercase tracking-wider">COMMENT</label>
              <textarea
                required
                value={rateForm.comment}
                onChange={(e) => setRateForm({ ...rateForm, comment: e.target.value })}
                className="bg-[#0d0e10] border border-white/10 rounded-sm p-2.5 text-xs text-slate-300 focus:outline-none focus:border-primary/50 resize-none"
                rows={3}
              />
            </div>

            <div className="pt-2 flex gap-4 font-medium text-slate-300 tracking-wide">
              <button
                type="button"
                onClick={() => setShowRateModal(false)}
                className="flex-1 py-2.5 border border-white/10 bg-white/5 hover:bg-slate-900 text-slate-300 hover:text-white transition-all text-xs font-bold tracking-wider rounded-xl cursor-pointer"
              >
                ABORT
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-primary hover:bg-primary/85 text-black font-bold text-xs rounded-xl cursor-pointer border-none transition-all"
              >
                SAVE
              </button>
            </div>
          </form>
        </div>
      )}

      {showContextModal && contextEnvelope && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-2xl border border-white/10 bg-[#111315] p-6 rounded-sm font-sans space-y-4 glass-panel p-6 flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 bg-primary rounded-full" />
                <h3 className="font-heading font-bold text-sm text-white tracking-widest uppercase">
                  CONTEXT ENVELOPE
                </h3>
              </div>
              <span className="font-medium text-slate-300 tracking-wide text-[10px] text-slate-500 uppercase">JSON-RPC 2.0</span>
            </div>

            <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
              This is the structured payload exchanged between agents during collaborative execution.
            </p>

            <div className="bg-black/60 border border-white/10 rounded-sm p-4 max-h-[380px] overflow-auto font-medium text-slate-300 tracking-wide text-[11px] text-success leading-5 select-text">
              <pre>{JSON.stringify(contextEnvelope, null, 2)}</pre>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowContextModal(false)}
                className="w-full py-2.5 btn-primary"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
