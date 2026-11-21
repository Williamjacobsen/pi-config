import { randomUUID } from "node:crypto";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { discoverAgents } from "./agents.ts";
import { getResultOutput, isFailedResult, runSingleAgent, type SingleResult, type SubagentDetails } from "./index.ts";

interface Job {
	id: string;
	agent: string;
	task: string;
	state: "running" | "cancelling" | "completed" | "failed" | "cancelled";
	controller: AbortController;
	result?: SingleResult;
	error?: string;
}

export function registerBackgroundAgents(pi: ExtensionAPI) {
	const jobs = new Map<string, Job>();

	pi.on("session_shutdown", async () => {
		for (const job of jobs.values()) if (job.state === "running" || job.state === "cancelling") job.controller.abort();
		jobs.clear();
	});

	pi.registerCommand("agent-jobs", {
		description: "Show background subagent jobs in this session",
		handler: async (_args, ctx) => {
			const lines = [...jobs.values()].map((j) => `${j.id} ${j.agent}: ${j.state}`);
			ctx.ui.notify(lines.join("\n") || "No background jobs in this session.", "info");
		},
	});

	pi.registerTool({
		name: "background_agent",
		label: "Background agent",
		description: "Start an independent user-level subagent without waiting, inspect jobs/results, or cancel a job. Jobs run only for this Pi session and are cancelled on shutdown/reload. At most two coder jobs may run per session. Check results and integrate before claiming completion.",
		parameters: Type.Object({
			action: Type.Union([Type.Literal("start"), Type.Literal("status"), Type.Literal("cancel")]),
			agent: Type.Optional(Type.String({ description: "User-level agent name for start" })),
			task: Type.Optional(Type.String({ description: "Task and acceptance criteria for start" })),
			cwd: Type.Optional(Type.String({ description: "Working directory for start" })),
			id: Type.Optional(Type.String({ description: "Job ID for status or cancel; omit for a status list" })),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const reply = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], details: undefined, isError });
			if (params.action === "status") {
				if (!params.id) return reply([...jobs.values()].map((j) => `${j.id} ${j.agent}: ${j.state} — ${j.task}`).join("\n") || "No background jobs.");
				const job = jobs.get(params.id);
				if (!job) return reply("Unknown job ID.", true);
				return reply(`${job.id} ${job.agent}: ${job.state}\n${job.result ? getResultOutput(job.result).slice(0, 50000) : job.error ?? ""}`);
			}
			if (params.action === "cancel") {
				const job = params.id && jobs.get(params.id);
				if (!job || job.state !== "running") return reply("Job not found or not running.", true);
				job.state = "cancelling";
				job.controller.abort();
				return reply(`Cancellation requested for ${job.id}.`);
			}
			if (!params.agent || !params.task?.trim()) return reply("Start requires agent and task.", true);
			const agents = discoverAgents(ctx.cwd, "user").agents;
			if (!agents.some((a) => a.name === params.agent)) return reply(`Unknown user-level agent: ${params.agent}`, true);
			if (params.agent === "coder" && [...jobs.values()].filter((j) => j.agent === "coder" && (j.state === "running" || j.state === "cancelling")).length >= 2)
				return reply("Two coder jobs are already running in this session.", true);
			const job: Job = { id: randomUUID().slice(0, 8), agent: params.agent, task: params.task, state: "running", controller: new AbortController() };
			jobs.set(job.id, job);
			const task = `${params.task}\n\nSafety constraints: Never read sensitive information. Do not create project-level AGENTS.md files. Do not commit unless explicitly authorized. Do not delegate further.`;
			const details = (results: SingleResult[]): SubagentDetails => ({ mode: "single", agentScope: "user", projectAgentsDir: null, results });
			void runSingleAgent(ctx.cwd, agents, job.agent, task, params.cwd, undefined, job.controller.signal, undefined, details)
				.then((result) => {
					job.result = result;
					if (job.state === "cancelling") job.state = "cancelled";
					else if (job.state === "running") job.state = isFailedResult(result) ? "failed" : "completed";
				})
				.catch((error) => {
					job.error = String(error);
					if (job.state === "cancelling") job.state = "cancelled";
					else if (job.state === "running") job.state = "failed";
				})
				.finally(() => {
					if (jobs.has(job.id) && ctx.hasUI) ctx.ui.notify(`Background agent ${job.id} (${job.agent}): ${job.state}. Ask Pi to check the result.`, job.state === "failed" ? "error" : "info");
				});
			return reply(`Started ${job.agent} as ${job.id}. Continue independent work; use status with this ID to collect the result.`);
		},
	});
}
