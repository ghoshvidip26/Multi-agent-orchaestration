"use client";

import { useEffect, useRef } from "react";

type FlowNode = {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: "idle" | "active" | "done" | "error";
  parallel?: boolean;
  color: string;
};

type FlowEdge = {
  from: string;
  to: string;
  animated?: boolean;
  parallel?: boolean;
};

type CompletedStep = {
  id: string;
  title: string;
  elapsedMs: number;
  status: "done" | "error";
  payloadSizeBytes: number;
};

type Props = {
  activeStep: string;
  completedSteps: CompletedStep[];
  isRunning: boolean;
  structuredPlan: (string | string[])[] | null;
  stepElapsed: number;
};

export default function FlowGraph({ activeStep, completedSteps, isRunning, structuredPlan, stepElapsed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Build nodes and edges from the structured plan
  const plan = structuredPlan || [
    ["research-agent", "discovery-agent"],
    "analysis-agent",
    "ranking-agent",
    "review-agent",
  ];

  const nodeConfig: Record<string, { label: string; sublabel: string; color: string }> = {
    "input": { label: "USER INPUT", sublabel: "Query Parser", color: "#6366f1" },
    "planner": { label: "PLANNER", sublabel: "Workflow Router", color: "#6366f1" },
    "research-agent": { label: "RESEARCH", sublabel: "Context Gather", color: "#10b981" },
    "discovery-agent": { label: "DISCOVERY", sublabel: "Product Search", color: "#06b6d4" },
    "analysis-agent": { label: "ANALYSIS", sublabel: "Price Intelligence", color: "#f59e0b" },
    "ranking-agent": { label: "RANKING", sublabel: "Best Match", color: "#8b5cf6" },
    "review-agent": { label: "REVIEW", sublabel: "Quality Pass", color: "#10b981" },
    "output": { label: "OUTPUT", sublabel: "Final Result", color: "#22c55e" },
  };

  const getStatus = (id: string): "idle" | "active" | "done" | "error" => {
    if (activeStep === "error" && !completedSteps.some(s => s.id === id)) return "idle";
    
    // Map activeStep to agent IDs
    const activeMapping: Record<string, string> = {
      "research": "research-agent",
      "shopping": "discovery-agent",
      "pricing": "analysis-agent",
      "recommendation": "ranking-agent",
      "review": "review-agent",
      "trigger": "input",
      "orchestrate": "planner",
    };
    
    const mappedActive = activeMapping[activeStep] || activeStep;
    
    if (mappedActive === id) return "active";
    if (completedSteps.some(s => s.id === id || s.id === id.replace("-agent", ""))) return "done";
    if (id === "input" && (activeStep !== "idle" && activeStep !== "trigger")) return "done";
    if (id === "planner" && activeStep !== "idle" && activeStep !== "trigger" && activeStep !== "orchestrate") return "done";
    if (activeStep === "success") {
      if (id === "output") return "done";
      return "done";
    }
    return "idle";
  };

  // Build the flow layout
  const NODE_W = 160;
  const NODE_H = 56;
  const CANVAS_W = 700;
  const CANVAS_H = 520;
  const Y_GAP = 76;
  const PARALLEL_GAP = 40;

  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];

  // Input node
  let currentY = 30;
  nodes.push({
    id: "input",
    label: nodeConfig["input"].label,
    sublabel: nodeConfig["input"].sublabel,
    x: CANVAS_W / 2 - NODE_W / 2,
    y: currentY,
    width: NODE_W,
    height: NODE_H,
    status: getStatus("input"),
    color: nodeConfig["input"].color,
  });

  // Planner node
  currentY += Y_GAP;
  nodes.push({
    id: "planner",
    label: nodeConfig["planner"].label,
    sublabel: nodeConfig["planner"].sublabel,
    x: CANVAS_W / 2 - NODE_W / 2,
    y: currentY,
    width: NODE_W,
    height: NODE_H,
    status: getStatus("planner"),
    color: nodeConfig["planner"].color,
  });
  edges.push({ from: "input", to: "planner", animated: getStatus("planner") === "active" });

  let prevIds = ["planner"];

  for (const step of plan) {
    currentY += Y_GAP;

    if (Array.isArray(step)) {
      // Parallel group - spread horizontally
      const totalWidth = step.length * NODE_W + (step.length - 1) * PARALLEL_GAP;
      const startX = CANVAS_W / 2 - totalWidth / 2;

      const groupIds: string[] = [];
      step.forEach((agentId, idx) => {
        const config = nodeConfig[agentId] || { label: agentId, sublabel: "", color: "#6366f1" };
        const x = startX + idx * (NODE_W + PARALLEL_GAP);
        nodes.push({
          id: agentId,
          label: config.label,
          sublabel: config.sublabel,
          x,
          y: currentY,
          width: NODE_W,
          height: NODE_H,
          status: getStatus(agentId),
          parallel: true,
          color: config.color,
        });
        groupIds.push(agentId);

        // Connect from all previous nodes
        for (const prev of prevIds) {
          edges.push({ from: prev, to: agentId, animated: getStatus(agentId) === "active", parallel: true });
        }
      });

      prevIds = groupIds;
    } else {
      // Sequential node
      const config = nodeConfig[step] || { label: step, sublabel: "", color: "#6366f1" };
      nodes.push({
        id: step,
        label: config.label,
        sublabel: config.sublabel,
        x: CANVAS_W / 2 - NODE_W / 2,
        y: currentY,
        width: NODE_W,
        height: NODE_H,
        status: getStatus(step),
        color: config.color,
      });

      for (const prev of prevIds) {
        edges.push({ from: prev, to: step, animated: getStatus(step) === "active" });
      }
      prevIds = [step];
    }
  }

  // Output node
  currentY += Y_GAP;
  nodes.push({
    id: "output",
    label: nodeConfig["output"].label,
    sublabel: nodeConfig["output"].sublabel,
    x: CANVAS_W / 2 - NODE_W / 2,
    y: currentY,
    width: NODE_W,
    height: NODE_H,
    status: getStatus("output"),
    color: nodeConfig["output"].color,
  });
  for (const prev of prevIds) {
    edges.push({ from: prev, to: "output", animated: getStatus("output") === "active" });
  }

  // Canvas animation
  const animOffsetRef = useRef(0);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    ctx.scale(dpr, dpr);

    const draw = () => {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      animOffsetRef.current += 0.5;

      // Draw edges
      for (const edge of edges) {
        const fromNode = nodes.find(n => n.id === edge.from);
        const toNode = nodes.find(n => n.id === edge.to);
        if (!fromNode || !toNode) continue;

        const x1 = fromNode.x + fromNode.width / 2;
        const y1 = fromNode.y + fromNode.height;
        const x2 = toNode.x + toNode.width / 2;
        const y2 = toNode.y;

        ctx.beginPath();
        ctx.moveTo(x1, y1);

        // Bezier curve for non-straight connections
        if (Math.abs(x1 - x2) > 5) {
          const midY = (y1 + y2) / 2;
          ctx.bezierCurveTo(x1, midY, x2, midY, x2, y2);
        } else {
          ctx.lineTo(x2, y2);
        }

        const isActive = edge.animated;
        const isDone = getStatus(edge.to) === "done" || getStatus(edge.from) === "done";

        if (isActive) {
          ctx.strokeStyle = "#a78bfa";
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -animOffsetRef.current;
        } else if (isDone) {
          ctx.strokeStyle = "rgba(34, 197, 94, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
        }

        ctx.stroke();
        ctx.setLineDash([]);

        // Draw arrow
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const arrowSize = 6;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - arrowSize * Math.cos(angle - 0.4), y2 - arrowSize * Math.sin(angle - 0.4));
        ctx.lineTo(x2 - arrowSize * Math.cos(angle + 0.4), y2 - arrowSize * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fillStyle = isActive ? "#a78bfa" : isDone ? "rgba(34, 197, 94, 0.5)" : "rgba(255,255,255,0.15)";
        ctx.fill();

        // Data packet animation for active edges
        if (isActive) {
          const t = (animOffsetRef.current % 60) / 60;
          let px, py;
          if (Math.abs(x1 - x2) > 5) {
            const midY = (y1 + y2) / 2;
            // Cubic bezier interpolation
            const mt = 1 - t;
            px = mt*mt*mt*x1 + 3*mt*mt*t*x1 + 3*mt*t*t*x2 + t*t*t*x2;
            py = mt*mt*mt*y1 + 3*mt*mt*t*midY + 3*mt*t*t*midY + t*t*t*y2;
          } else {
            px = x1 + (x2 - x1) * t;
            py = y1 + (y2 - y1) * t;
          }
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#a78bfa";
          ctx.shadowColor = "#a78bfa";
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      // Draw nodes
      for (const node of nodes) {
        const { x, y, width, height, status, color, label, sublabel, parallel } = node;

        // Node background
        ctx.beginPath();
        const radius = 12;
        ctx.roundRect(x, y, width, height, radius);

        if (status === "active") {
          ctx.fillStyle = "rgba(15, 15, 20, 0.9)";
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.shadowColor = color;
          ctx.shadowBlur = 15;
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else if (status === "done") {
          ctx.fillStyle = "rgba(15, 20, 15, 0.85)";
          ctx.fill();
          ctx.strokeStyle = "rgba(34, 197, 94, 0.6)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(20, 20, 25, 0.7)";
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Parallel indicator (lightning bolt)
        if (parallel && status !== "idle") {
          ctx.font = "bold 9px monospace";
          ctx.fillStyle = "#f59e0b";
          ctx.textAlign = "left";
          ctx.fillText("⚡", x + 6, y + 14);
        }

        // Status indicator dot
        const dotX = x + width - 14;
        const dotY = y + 10;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = status === "active" ? color : status === "done" ? "#22c55e" : "rgba(255,255,255,0.2)";
        ctx.fill();

        // Pulse for active
        if (status === "active") {
          const pulseSize = 3.5 + Math.sin(animOffsetRef.current * 0.1) * 2;
          ctx.beginPath();
          ctx.arc(dotX, dotY, pulseSize + 3, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.4;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Label
        ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = status === "active" ? color : status === "done" ? "#e2e8f0" : "#94a3b8";
        ctx.textAlign = "center";
        ctx.fillText(label, x + width / 2, y + height / 2 - 3);

        // Sublabel
        ctx.font = "9px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = status === "active" ? "rgba(255,255,255,0.7)" : "rgba(148, 163, 184, 0.6)";
        ctx.fillText(sublabel, x + width / 2, y + height / 2 + 12);

        // Timer for active node
        if (status === "active" && isRunning) {
          ctx.font = "bold 8px monospace";
          ctx.fillStyle = color;
          ctx.fillText(`${(stepElapsed / 1000).toFixed(1)}s`, x + width / 2, y + height - 6);
        }

        // Checkmark for done
        if (status === "done") {
          ctx.font = "10px system-ui";
          ctx.fillStyle = "#22c55e";
          ctx.textAlign = "left";
          ctx.fillText("✓", x + 8, y + height / 2 + 3);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  });

  return (
    <div className="relative w-full flex flex-col items-center">
      {/* Parallel execution badge */}
      {structuredPlan && structuredPlan.some(s => Array.isArray(s)) && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded-lg">
          <span className="text-amber-400 text-[9px] font-bold">⚡ PARALLEL EXECUTION</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        style={{ width: CANVAS_W, height: CANVAS_H }}
        className="w-full max-w-[700px]"
      />
    </div>
  );
}
