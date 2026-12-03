import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createCheckout, getBilling, getCheckoutStatus } from "@/lib/creem";
import { creditPacks, describePack } from "@/lib/creem/catalog";
import { estimateCost, getCreditBalance, listCreditTransactions } from "@/lib/creem/credits";
import { createStyleCheckout, listStyles, refreshStyleSplits } from "@/lib/creem/styles";
import { AppError, errorMessage } from "@/lib/http";
import { getJobStatus, getVideo, submitEdit } from "@/lib/jobs";
import { researchTopic } from "@/lib/keenable";
import { createProject, listCreatorProfiles } from "@/lib/projects";
import { checkoutInput, createProjectInput, editInput, id, topic, uploadInput } from "@/lib/schemas";
import { createUpload } from "@/lib/storage";
import type { User } from "@/types";

function tool<Input>(handler: (input: Input) => unknown) {
  return async (input: Input) => {
    try {
      const result = await handler(input);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (error) {
      const text = error instanceof AppError && error.status === 402 && error.message.startsWith("Insufficient")
        ? `${errorMessage(error)} Call list_credit_packs, then request_credits to get a Creem checkout link for the user to pay.`
        : error instanceof AppError && error.status === 402 && error.message.startsWith("This style is locked")
          ? `${errorMessage(error)} Call unlock_style with the styleId and give the user the checkout link.`
          : errorMessage(error);
      return { isError: true, content: [{ type: "text" as const, text }] };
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
  server.registerTool("list_credit_packs", {
    description: "List the production credit packs you can ask the user to buy, with prices in minor currency units, plus the current balance and edit cost.",
  }, tool(async () => ({ ...(await getCreditBalance(user)), editCost: estimateCost().credits, packs: creditPacks.map(describePack) })));
  server.registerTool("request_credits", {
    description: "Create a Creem checkout for a credit pack. You cannot pay yourself: give the returned checkoutUrl to the user, "
      + "ask them to complete payment, then call get_checkout_status with the requestId until the status is paid.",
    inputSchema: checkoutInput,
  }, tool(async (input) => {
    const checkout = await createCheckout(user, input, "agent");
    return checkout.mode === "mock"
      ? { ...checkout, note: "Demo mode: no payment provider is configured, so the pack was added immediately." }
      : { ...checkout, status: "pending", next: "Ask the user to open checkoutUrl and pay, then call get_checkout_status." };
  }));
  server.registerTool("get_checkout_status", {
    description: "Check whether the user has paid a credit-pack checkout. Credits are added once Creem confirms payment.",
    inputSchema: z.object({ requestId: id }),
  }, tool(({ requestId }) => getCheckoutStatus(user, requestId)));
  server.registerTool("get_billing_history", {
    description: "List recent credit purchases, edits, restored credits and refunds with the running balance.",
  }, tool(async () => {
    const { mode, credits, balanceSource } = await getBilling(user);
    return { mode, credits, balanceSource, transactions: await listCreditTransactions(user) };
  }));
  server.registerTool("list_styles", {
    description: "List the styles in the marketplace with price (minor currency units), author, author share and whether you may use them. "
      + "A project can use a locked style, but edits need it unlocked first with unlock_style.",
  }, tool(async () => {
    await refreshStyleSplits();
    return listStyles(user);
  }));
  server.registerTool("unlock_style", {
    description: "Create a Creem checkout for a one-time style license. You cannot pay yourself: give the returned checkoutUrl to the user, "
      + "ask them to complete payment, then call get_checkout_status with the requestId until the status is paid.",
    inputSchema: z.object({ styleId: id }),
  }, tool(async ({ styleId }) => {
    const checkout = await createStyleCheckout(user, styleId, "agent");
    return checkout.mode === "mock"
      ? { ...checkout, note: "Demo mode: no payment provider is configured, so the style was unlocked immediately." }
      : { ...checkout, status: "pending", next: "Ask the user to open checkoutUrl and pay, then call get_checkout_status with the requestId until the status is paid. Then start the edit again." };
  }));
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
