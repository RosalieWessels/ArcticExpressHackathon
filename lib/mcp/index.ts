import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { estimateCost, getCreditBalance } from "@/lib/creem/credits";
import { errorMessage } from "@/lib/http";
import { getJobStatus, getVideo, submitEdit } from "@/lib/jobs";
import { researchTopic } from "@/lib/keenable";
import { createProject, listCreatorProfiles } from "@/lib/projects";
import { createProjectInput, editInput, id, topic, uploadInput } from "@/lib/schemas";
import { createUpload } from "@/lib/storage";
import type { User } from "@/types";

function tool<Input>(handler: (input: Input) => unknown) {
  return async (input: Input) => {
    try {
      const result = await handler(input);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text" as const, text: errorMessage(error) }] };
    }
  };
}

export function createMcpServer(user: User) {
  const server = new McpServer({ name: "creator-studio", version: "0.1.0" });
  const jobIdInput = z.object({ jobId: id });
  const agentEdit = editInput.omit({ revisionOf: true }).required({ maxCredits: true });
  server.registerTool("list_creator_profiles", { description: "List your creative profiles." }, tool(() => listCreatorProfiles(user)));
  server.registerTool("create_project", { description: "Create a project.", inputSchema: createProjectInput },
    tool((input) => createProject(user, input)));
  server.registerTool("get_upload_url", { description: "Get a signed PUT URL for footage or a style reference.", inputSchema: uploadInput },
    tool((input) => createUpload(user, input)));
  server.registerTool("research_topic", { description: "Find supporting sources for a story topic.", inputSchema: z.object({ topic }) },
    tool((input) => researchTopic(input.topic)));
  server.registerTool("estimate_cost", { description: "Estimate the production credits for one edit." }, tool(estimateCost));
  server.registerTool("get_credit_balance", { description: "Get your available production credits." }, tool(() => getCreditBalance(user)));
  server.registerTool("edit_video", { description: "Queue an edit within the authorized credit limit.", inputSchema: agentEdit },
    tool((input) => submitEdit(user, input)));
  server.registerTool("get_job_status", { description: "Read an editing job's progress.", inputSchema: jobIdInput },
    tool(({ jobId }) => getJobStatus(user, jobId)));
  server.registerTool("get_video", { description: "Get a signed download URL for a completed video.", inputSchema: jobIdInput },
    tool(({ jobId }) => getVideo(user, jobId)));
  server.registerTool("revise_video", {
    description: "Queue a new version of an existing video within the authorized credit limit.",
    inputSchema: agentEdit.extend({ revisionOf: id }),
  }, tool((input) => submitEdit(user, input)));
  return server;
}
