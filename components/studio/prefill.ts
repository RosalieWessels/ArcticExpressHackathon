"use client";

import type { ResearchContext } from "@/types";

/** A starting brief handed to the studio, e.g. when a project is made from a headline. */
export interface StudioPrefill { prompt?: string; researchContext?: ResearchContext }

const key = (projectId: string) => `atelier:prefill:${projectId}`;

export function savePrefill(projectId: string, prefill: StudioPrefill) {
  try {
    sessionStorage.setItem(key(projectId), JSON.stringify(prefill));
  } catch {
    // Storage blocked: the studio simply opens empty.
  }
}

/** Read once: the brief is consumed when the studio opens. */
export function takePrefill(projectId: string): StudioPrefill | undefined {
  try {
    const raw = sessionStorage.getItem(key(projectId));
    if (!raw) return undefined;
    sessionStorage.removeItem(key(projectId));
    return JSON.parse(raw) as StudioPrefill;
  } catch {
    return undefined;
  }
}
