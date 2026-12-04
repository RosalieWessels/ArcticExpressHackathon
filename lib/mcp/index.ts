import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { contactSheetImage, demoContactSheet, getAnalysis, startAnalysis } from "@/lib/analysis";
import { appUrl, editorMode } from "@/lib/config";
import { createCheckout, getBilling, getCheckoutStatus } from "@/lib/creem";
import { creditPacks, describePack } from "@/lib/creem/catalog";
import { estimateCost, getCreditBalance, listCreditTransactions } from "@/lib/creem/credits";
import { AppError, errorMessage } from "@/lib/http";
import { getJobStatus, getVideo, submitEdit } from "@/lib/jobs";
import { researchTopic } from "@/lib/keenable";
import { findBrandDeals, listBrandDeals, startProjectFromBrandIdea, updateBrandLead } from "@/lib/keenable/brands";
import { analyzeCreator, startProjectFromGap } from "@/lib/keenable/gaps";
import {
  createTrendWatch, deleteTrendWatch, findBreakingNews, getTrendItems, listTrendWatches, maxWatchesPerCreator, startProjectFromTrend,
} from "@/lib/keenable/trends";
import { listContentLibrary } from "@/lib/content";
import { addClipsToProject, createCreatorProfile, createProject, getProject, listCreatorProfiles, requireProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import { suggestionsFor } from "@/lib/suggestions";
import {
  addClipsInput, analyzeInput, brandLeadStatus, brandScanInput, checkoutInput, createGapAnalysisInput, createProjectInput, editInput, editPlan, id, libraryLinkInput, niche, referenceLinkInput, suggestionsInput, saveStyleInput, topic,
  trendInterval, trendSourceList, uploadInput,
} from "@/lib/schemas";
import { createUpload } from "@/lib/storage";
import { addReferenceLink } from "@/lib/storage/links";
import { addLibraryLink, listStyleLibrary } from "@/lib/library";
import type { BrandLead, User } from "@/types";

function leadSummary(lead: BrandLead) {
  return {
    leadId: lead.id, brand: lead.name, category: lead.category, about: lead.about, website: lead.website, score: lead.score, status: lead.status,
    channels: lead.channels, sponsorCount: lead.sponsorCount, trackRecord: lead.trackRecord, contact: lead.contact, fit: lead.fit,
    sponsoredCreators: lead.sponsoredCreators,
    evidence: lead.evidence.slice(0, 3).map((post) => ({ url: post.url, channel: post.channel, sponsored: post.author, signal: post.signal, text: post.caption })),
    ideas: lead.ideas, pitch: lead.pitch, notes: lead.notes,
  };
}

function failure(error: unknown) {
  const text = error instanceof AppError && error.status === 402 && error.message.startsWith("Insufficient")
    ? `${errorMessage(error)} Call list_credit_packs, then request_credits to get a Creem checkout link for the user to pay.`
    : errorMessage(error);
  return { isError: true, content: [{ type: "text" as const, text }] };
}

function tool<Input>(handler: (input: Input) => unknown) {
  return async (input: Input) => {
    try {
      const result = await handler(input);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (error) {
      return failure(error);
    }
  };
}

/** Like `tool`, but the handler may add one JPEG (base64) that Claude can look at. */
function imageTool<Input>(handler: (input: Input) => Promise<{ result: unknown; jpeg?: string }>) {
  return async (input: Input) => {
    try {
      const { result, jpeg } = await handler(input);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(result) },
          ...(jpeg ? [{ type: "image" as const, data: jpeg, mimeType: "image/jpeg" }] : []),
        ],
      };
    } catch (error) {
      return failure(error);
    }
  };
}

/*
 * The mock editor renders an EditPlan Claude writes and fakes analysis and preview frames. The Boat
 * worker does none of these yet (it plans every cut itself), so on Boat the server leaves out
 * analyze_media, render_edit_plan and get_preview_frames, and create_reel walks Claude through
 * edit_video instead. Offering them there only led Claude into errors.
 */
const planSteps = `3. Use saved referenceStyle observations from list_style_library where available. For footage or references that still need analysis, call analyze_media, then poll get_analysis until ready and look at any contact sheets.
4. Learn the style from the references: pacing (avgShotSeconds, cutsPerMinute), hook length, captions, text density, music energy, palette, and how the story is built. Save it with save_style_profile (pass the projectId) and tell the user the 3–4 signature moves you found.
5. Plan the cut of the footage in that style as an EditPlan: strong hook in the first seconds, clips with exact in/out times inside each video's duration, captions and overlays, transitions, audio. Prefer the transcript's best lines.
6. Check the cost with estimate_cost (kind "render") and the balance with get_credit_balance. Ask the user for a credit limit if they have not given one. Then render_edit_plan with that maxCredits.
7. Poll get_job_status until completed, then get_preview_frames and review your own cut against the style. If the hook or pacing is off, fix the plan and render again with revisionOf. Finally give the user get_video's link.`;

const agentSteps = `3. Read the referenceStyle observations that list_style_library returns, where there are any, and tell the user the 3–4 signature moves you see. Do not guess a style for references without observations: the editor studies those videos itself.
4. Write the brief for the editor in plain words: the hook, the moments or lines to keep, pacing, captions, text overlays and length. If the project came from start_project_from_trend, start_project_from_gap or start_project_from_brand_idea, use its starterPrompt and pass its researchContext.
5. Check the cost with estimate_cost (kind "autonomous") and the balance with get_credit_balance. Ask the user for a credit limit if they have not given one. Then call edit_video with the brief as instructions, maxCredits, and sourceAssetId: the clip to edit (required when the project has more than one clip).
6. Poll get_job_status every 15 seconds until completed or failed; an edit takes a few minutes. If it fails, its credits are returned: tell the user the message.
7. Call suggest_improvements with the job ID and show the user the suggestions. If they want changes, call revise_video with revisionOf set to the job ID and the chosen fixes as instructions. Finally give the user get_video's link.`;

/** Walks Claude through connector mode. Shown as a prompt (slash command) in clients that support MCP prompts. */
const createReelPrompt = (goal: string, projectId: string | undefined, planRenders: boolean) => `You are editing a short vertical video with Creator Studio's tools. Goal: ${goal}
${projectId ? `Use project ${projectId}.` : "Start with create_project, or use an existing project from the user."}

Work in this order and keep the user informed in one short line per step:
1. get_project: see the footage and style references, with asset IDs and durations. If there is no footage, call get_upload_link and ask the user to add their videos there, then wait.
2. list_style_library: the reels the creator saved to their account as their style. Use them as references alongside the project's own.
${planRenders ? planSteps : agentSteps}

If a tool says credits are insufficient, call list_credit_packs, then request_credits, give the user the checkout link, and poll get_checkout_status before retrying. Never invent asset IDs, times or results.`;

export function createMcpServer(user: User) {
  const server = new McpServer({ name: "creator-studio", version: "0.1.0" });
  // Only the mock editor renders Claude's own EditPlan, analyzes on request and returns preview frames.
  const planRenders = editorMode() === "mock";
  const jobIdInput = z.object({ jobId: id });
  const agentEdit = editInput.omit({ revisionOf: true }).required({ maxCredits: true });
  server.registerTool("list_creator_profiles", { description: "List your creative profiles." }, tool(() => listCreatorProfiles(user)));
  server.registerTool("create_project", { description: "Create a project.", inputSchema: createProjectInput },
    tool((input) => createProject(user, input)));
  server.registerTool("get_project", {
    description: "Read a project: its footage, style references and output videos (asset IDs, kinds, readiness, durations), "
      + "whether each video is analyzed, and its edit jobs.",
    inputSchema: z.object({ projectId: id }),
  }, tool(async ({ projectId }) => {
    const { project, assets, jobs } = await getProject(user, projectId);
    const analyses = await Promise.all(assets.map((asset) => store().getAnalysis(asset.id)));
    return {
      project,
      assets: assets.map((asset, index) => ({
        ...asset,
        durationSeconds: asset.durationSeconds ?? analyses[index]?.durationSeconds,
        analysis: analyses[index]?.status ?? "not_analyzed",
      })),
      jobs,
    };
  }));
  server.registerTool("get_upload_link", {
    description: "Get a link to the project page where the user can upload footage and style references in the browser. "
      + "Use it when you cannot upload files yourself, as in claude.ai.",
    inputSchema: z.object({ projectId: id }),
  }, tool(async ({ projectId }) => {
    await requireProject(user, projectId);
    return {
      url: appUrl(`/projects/${projectId}`),
      next: "Ask the user to open the link and upload their videos, then call get_project to see them.",
    };
  }));
  server.registerTool("list_content_library", {
    description: "List every clip and B-roll the user has uploaded to any project, newest first, with the projects each is used in. "
      + "Pass asset IDs to create_project (assetIds) or add_clips_to_project to reuse clips without uploading them again.",
  }, tool(async () => (await listContentLibrary(user)).map(({ asset, projects }) => ({
    assetId: asset.id, filename: asset.filename, role: asset.role ?? "clip", durationSeconds: asset.durationSeconds,
    uploadedAt: asset.createdAt, projects,
  }))));
  server.registerTool("add_clips_to_project", {
    description: "Add clips from the content library to a project. Returns the new project asset IDs to use in edits. No edit starts.",
    inputSchema: addClipsInput.extend({ projectId: id }),
  }, tool(({ projectId, assetIds }) => addClipsToProject(user, projectId, assetIds)));
  server.registerTool("get_upload_url", { description: "Get a signed PUT URL for footage or a style reference.", inputSchema: uploadInput },
    tool((input) => createUpload(user, input)));
  server.registerTool("add_reference_link", {
    description: "Add a style reference video from an Instagram, TikTok or YouTube link. It downloads in the background; "
      + "poll the project until the asset is ready before starting an edit.",
    inputSchema: referenceLinkInput,
  }, tool((input) => addReferenceLink(user, input)));
  server.registerTool("list_style_library", {
    description: "List the creator's saved style references (asset IDs, readiness, durations, source links) and whether each "
      + "is analyzed. Autonomous edits use the saved style evidence and selected visual examples when the library is enabled.",
  }, tool(async () => {
    const assets = await listStyleLibrary(user);
    const analyses = await Promise.all(assets.map((asset) => store().getAnalysis(asset.id)));
    return assets.map((asset, index) => ({
      ...asset,
      durationSeconds: asset.durationSeconds ?? analyses[index]?.durationSeconds,
      analysis: asset.referenceStyle ? "ready"
        : asset.referenceWork?.status === "working" ? "pending"
        : asset.referenceWork?.status === "failed" ? "failed" : analyses[index]?.status ?? "not_analyzed",
    }));
  }));
  server.registerTool("save_style_reference", {
    description: "Save an Instagram, TikTok or YouTube video to the creator's style library so every future edit follows that style.",
    inputSchema: libraryLinkInput,
  }, tool((input) => addLibraryLink(user, input)));
  server.registerTool("research_topic", { description: "Find supporting sources for a story topic.", inputSchema: z.object({ topic }) },
    tool((input) => researchTopic(input.topic)));
  server.registerTool("find_breaking_news", {
    description: "Search fresh headlines for a niche (for example \"AI\", or a description in the creator's own words), newest first and "
      + "grouped by story, with source, platform (sourceType) and URL. sources picks where to look: news (web news, last 24 h), research "
      + "(arXiv and Hugging Face), instagram, tiktok, x, youtube (Shorts); omit it to use the creator's saved settings. "
      + "Each item's id can be passed to start_project_from_trend. provider \"mock\" means demo headlines, not real news.",
    inputSchema: z.object({ niche, sources: trendSourceList.optional() }),
  }, tool(({ niche, sources }) => findBreakingNews(user, niche, sources)));
  server.registerTool("watch_niche", {
    description: "Create a standing Keenable monitor that checks a niche for new stories on a schedule (interval 30m, 1h, 6h or 1d; default 1h). "
      + `At most ${maxWatchesPerCreator} watches per creator, and the first results can take a few minutes; read them with get_trends. `
      + "Each watch costs the team Keenable credits, so only call this when the user asks to keep watching a niche; for a one-off look, use find_breaking_news.",
    inputSchema: z.object({ niche, interval: trendInterval.default("1h"), sources: trendSourceList.optional()
      .describe("Where to watch: news, research, instagram, tiktok, x, youtube. Defaults to the creator's saved settings.") }),
  }, tool((input) => createTrendWatch(user, input)));
  server.registerTool("list_trend_watches", {
    description: "List the creator's trend watches (watch id, niche, interval, status, next run, and why a monitor was disabled, if it was).",
  }, tool(() => listTrendWatches(user)));
  server.registerTool("get_trends", {
    description: "Read the newest headlines found by the creator's watches, newest first, with Keenable's importance (1 to 5) and sameStory "
      + "(how many other outlets cover it). Pass a watchId from list_trend_watches for one watch, and minImportance to keep only bigger "
      + "stories (default 3). Each item's id can be passed to start_project_from_trend.",
    inputSchema: z.object({
      watchId: id.optional(),
      minImportance: z.number().int().min(1).max(5).optional(),
    }),
  }, tool(({ watchId, minImportance }) => getTrendItems(user, { watchId, minImportance })));
  server.registerTool("stop_watching_niche", {
    description: "Delete a trend watch and its stored headlines, and stop its Keenable monitor. Use the watchId from list_trend_watches or watch_niche.",
    inputSchema: z.object({ watchId: id }),
  }, tool(async ({ watchId }) => {
    await deleteTrendWatch(user, watchId);
    return { deleted: true };
  }));
  server.registerTool("start_project_from_trend", {
    description: "Create a project from a headline (an item id from find_breaking_news or get_trends), with the story's sources attached "
      + "as researchContext and a starterPrompt for the edit. Next, call get_upload_link so the user can add footage; then pass the "
      + `starterPrompt as instructions and the researchContext to edit_video${planRenders ? " (or use them to plan render_edit_plan)" : ""}, citing only facts the sources support.`,
    inputSchema: z.object({ itemId: id }),
  }, tool(({ itemId }) => startProjectFromTrend(user, itemId)));
  server.registerTool("find_content_gaps", {
    description: "Analyse a public Instagram creator (handle, \"@handle\" or profile URL): their content topics, similar creators (peers) "
      + "found through those topics, gaps (topics peers cover and the creator doesn't) and ranked \"post next\" ideas, each backed by real "
      + "peer posts. Takes 30 to 60 seconds. Pass analysisId and an idea's id to start_project_from_gap. provider \"mock\" means demo data.",
    inputSchema: createGapAnalysisInput,
  }, tool(async ({ handle }) => {
    const analysis = await analyzeCreator(user, handle);
    return {
      analysisId: analysis.id,
      handle: analysis.handle,
      provider: analysis.provider,
      profile: { name: analysis.profile.name, followers: analysis.profile.followers },
      topics: analysis.topics.map((topic) => ({ id: topic.id, name: topic.name, covered: topic.covered, creatorPosts: topic.posts.length, peers: topic.peers, bestLikes: topic.bestLikes })),
      peers: analysis.peers.map((peer) => ({ handle: peer.handle, name: peer.name, followers: peer.followers, topicIds: peer.topicIds })),
      ideas: analysis.ideas.map((idea) => ({
        id: idea.id, kind: idea.kind, topicId: idea.topicId, title: idea.title, hook: idea.hook, why: idea.why, score: idea.score,
        proof: idea.proof.map((post) => ({ url: post.url, author: post.author, likes: post.likes, caption: post.caption.slice(0, 160) })),
      })),
    };
  }));
  server.registerTool("start_project_from_gap", {
    description: "Create a project from a content gap idea (analysisId and an idea id from find_content_gaps), with the idea's peer posts "
      + "attached as researchContext and a starterPrompt for an original reel in the creator's own voice. Next, call get_upload_link so the "
      + "user can add footage; then pass the starterPrompt as instructions and the researchContext to edit_video.",
    inputSchema: z.object({ analysisId: id, ideaId: id }),
  }, tool(({ analysisId, ideaId }) => startProjectFromGap(user, analysisId, ideaId)));
  server.registerTool("find_brand_deals", {
    description: "Find brands that repeatedly pay for sponsorships in this creator's niche, using Keenable: paid Instagram posts (paid "
      + "partnership label, #ad), sponsored YouTube videos and sponsored newsletter issues, plus sponsor-database track records. Only paid "
      + "sponsorships count (no affiliate, ambassador or campus programmes). Each lead has the placements as proof, a public contact route "
      + "(partnerships email or page, or agencies named in sources; never guessed), why it fits, two reel ideas and a pitch email. Leads are "
      + "saved in the creator's lead list (merged by brand). Takes about a minute. Run find_content_gaps first for better similar creators.",
    inputSchema: brandScanInput,
  }, tool(async ({ handle, niche }) => {
    const { scan, leads } = await findBrandDeals(user, handle, niche || undefined);
    return { scanId: scan.id, niche: scan.niche, provider: scan.provider, stats: scan.stats, leads: leads.map(leadSummary) };
  }));
  server.registerTool("list_brand_leads", {
    description: "The creator's saved brand leads, best first, with outreach status (new, contacted, replied, negotiating, won, passed).",
    inputSchema: z.object({ status: brandLeadStatus.optional() }),
  }, tool(async ({ status }) => (await listBrandDeals(user)).leads.filter((lead) => !status || lead.status === status).map(leadSummary)));
  server.registerTool("update_brand_lead", {
    description: "Set a brand lead's outreach status and notes, e.g. after the user sends the pitch (status \"contacted\").",
    inputSchema: z.object({ leadId: id, status: brandLeadStatus.optional(), notes: z.string().max(2000).optional() }),
  }, tool(async ({ leadId, status, notes }) => leadSummary(await updateBrandLead(user, leadId, { status, notes }))));
  server.registerTool("start_project_from_brand_idea", {
    description: "Create a project from one of a brand lead's reel ideas (ideaIndex 0 or 1), with the brand's sponsored posts as researchContext "
      + "and a starterPrompt that builds the brand in with an ad label. Then get_upload_link, and edit_video with the starterPrompt.",
    inputSchema: z.object({ leadId: id, ideaIndex: z.number().int().min(0).max(1) }),
  }, tool(({ leadId, ideaIndex }) => startProjectFromBrandIdea(user, leadId, ideaIndex)));
  server.registerTool("estimate_cost", {
    description: planRenders
      ? "Credits for one job: \"autonomous\" (edit_video, our agent plans the cut), \"render\" (render_edit_plan, "
        + "you planned it), \"analyze\" (analyze_media, one batch of up to 10 videos) or \"suggestions\" (suggest_improvements)."
      : "Credits for one job: \"autonomous\" (edit_video or revise_video) or \"suggestions\" (suggest_improvements).",
    inputSchema: z.object({ kind: z.enum(["autonomous", "render", "analyze", "suggestions"]).optional() }),
  }, tool(({ kind }) => estimateCost(kind)));
  if (planRenders) server.registerTool("analyze_media", {
    description: "Measure videos for style learning and planning: shots, pacing, transcript, loudness and a contact sheet. "
      + "Accepts project videos and style library videos in one batch. Starts a job and returns at once; poll get_analysis. Costs one analyze batch; videos analyzed before are free.",
    inputSchema: analyzeInput,
  }, tool((input) => startAnalysis(user, input)));
  server.registerTool("get_analysis", {
    description: (planRenders
      ? "Read one video's analysis. "
      : "Read the measurement of a rendered version (pass its job ID); Atelier measures each version when it finishes rendering. ")
      + "When ready it includes shots, avgShotSeconds, cutsPerMinute, transcript with times, "
      + "loudness, and a contact sheet image of keyframes. source \"mock\" means demo numbers, not a real measurement.",
    inputSchema: z.object({ assetId: id }),
  }, imageTool(async ({ assetId }) => {
    const analysis = await getAnalysis(user, assetId);
    if (analysis.status !== "ready") return { result: { ...analysis, next: "Not ready yet; call get_analysis again in a few seconds." } };
    return { result: analysis, jpeg: await contactSheetImage(analysis) };
  }));
  server.registerTool("save_style_profile", {
    description: "Save a creative style learned from reference videos: name, a one-paragraph description, 3–8 traits, and the measured "
      + "style fingerprint. Pass projectId to use it for that project's edits.",
    inputSchema: saveStyleInput,
  }, tool(async ({ projectId, ...profile }) => {
    const project = projectId ? await requireProject(user, projectId) : undefined;
    const saved = await createCreatorProfile(user, profile);
    if (project) await store().saveProject({ ...project, creativeProfileId: saved.id });
    return { profile: saved, usedByProject: project?.id };
  }));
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
  server.registerTool("edit_video", {
    description: "Autonomous edit: our agent plans and renders the cut from your instructions, within the authorized credit limit. "
      + "It edits one clip: pass sourceAssetId (a footage asset ID from get_project) when the project has more than one. "
      + "The newest saved style references are added unless useStyleLibrary is false. Returns a job; poll get_job_status."
      + (planRenders ? " If you planned the cut yourself, use render_edit_plan instead; it costs less." : ""),
    inputSchema: agentEdit,
  }, tool((input) => submitEdit(user, input)));
  if (planRenders) server.registerTool("render_edit_plan", {
    description: "Render an EditPlan you wrote, exactly as written, within the authorized credit limit. Clip times are seconds inside "
      + "each source video (see get_project and get_analysis); overlay times are on the output timeline. Returns a job; poll get_job_status. "
      + "Pass revisionOf with a previous job ID to make a new version.",
    inputSchema: z.object({
      projectId: id,
      plan: editPlan,
      maxCredits: z.number().int().positive(),
      notes: z.string().trim().max(2000).optional().describe("Anything the renderer should know beyond the plan"),
      revisionOf: id.optional(),
    }),
  }, tool(({ notes, ...input }) => submitEdit(user, { ...input, instructions: notes || "Render the attached edit plan exactly." })));
  if (planRenders) server.registerTool("get_preview_frames", {
    description: "Look at keyframes of a completed video as one contact-sheet image, to review the cut before handing it over.",
    inputSchema: jobIdInput,
  }, imageTool(async ({ jobId }) => {
    const job = await getJobStatus(user, jobId);
    if (job.event.status !== "completed") throw new AppError(409, "The video is not ready yet. Poll get_job_status.");
    return {
      result: { jobId, frames: 8, layout: "4×2, 0.5 s apart", source: "mock", note: "Demo worker: every render returns the sample video." },
      jpeg: await contactSheetImage({ contactSheet: demoContactSheet }),
    };
  }));
  server.registerTool("suggest_improvements", {
    description: "Suggestions for a video: measured improvements for its hook, pacing, captions, sound, framing, ending "
      + "and length, each with a timestamp, the evidence and target it rests on, a severity and a fix, plus a 1–10 score, "
      + "measured strengths and coverage (areas it could not check, and why). Pass a completed job ID to review that version, "
      + "or a footage or reference asset ID. Measurements come from the "
      + "Boat worker or FFmpeg on the server (free); a write-up by Claude costs 1 credit (source \"rules\": free, straight from "
      + "the checks). Each suggestion's fix has mode \"apply\" (a revision can make it) or \"manual\" (the creator does it, e.g. "
      + "trim or re-export). Show the user the suggestions, ask which to apply, then call revise_video with revisionOf set to the "
      + "job ID and instructions joining the chosen apply fixes (fixInstructions joins all of them).",
    inputSchema: suggestionsInput,
  }, tool((input) => suggestionsFor(user, input)));
  server.registerTool("get_job_status", { description: "Read an editing job's progress.", inputSchema: jobIdInput },
    tool(({ jobId }) => getJobStatus(user, jobId)));
  server.registerTool("get_video", { description: "Get a signed download URL for a completed video.", inputSchema: jobIdInput },
    tool(({ jobId }) => getVideo(user, jobId)));
  server.registerTool("revise_video", {
    description: "Queue a new version of an existing video within the authorized credit limit.",
    inputSchema: agentEdit.extend({ revisionOf: id }),
  }, tool((input) => submitEdit(user, input)));
  server.registerPrompt("create_reel", {
    title: "Create a reel in my style",
    description: planRenders
      ? "Learn the creator's style from their reference videos, plan a cut of their footage, render it and review it."
      : "Brief Atelier's editor on the creator's footage and style references, then review the cut and revise it.",
    argsSchema: {
      goal: z.string().describe("What the video should be, for example \"a 30-second reel of today's ice dive in my Instagram style\""),
      projectId: z.string().optional().describe("An existing project ID"),
    },
  }, ({ goal, projectId }) => ({
    messages: [{ role: "user" as const, content: { type: "text" as const, text: createReelPrompt(goal, projectId, planRenders) } }],
  }));
  return server;
}
