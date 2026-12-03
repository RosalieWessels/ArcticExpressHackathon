import type { EditJob } from "../../types";

// Rosalie's integration point. Provision a Boat VM and launch its worker before
// returning the execution ID. The worker receives only the EditJob envelope.
export async function startBoatEditingJob(_job: EditJob): Promise<string> {
  throw new Error("Boat dispatch is not wired in V0. Set MOCK_MODE=true.");
}
