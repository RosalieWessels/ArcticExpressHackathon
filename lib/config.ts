export function mockMode() {
  return process.env.MOCK_MODE === undefined || process.env.MOCK_MODE === "true";
}

function choice<T extends string>(name: string, options: readonly T[], fallback: T): T {
  const value = process.env[name];
  if (!value) return fallback;
  if (!options.includes(value as T)) throw new Error(`${name} must be one of: ${options.join(", ")}.`);
  return value as T;
}

// Each boundary can be switched on its own, so one teammate can use real
// Firebase while another still runs the mock editor. Unset values follow MOCK_MODE.
export const dataMode = () => choice("DATA_MODE", ["memory", "firebase"] as const, mockMode() ? "memory" : "firebase");
export const authMode = () => choice("AUTH_MODE", ["demo", "firebase"] as const, mockMode() ? "demo" : "firebase");
export const editorMode = () => choice("EDITOR_MODE", ["mock", "boat"] as const, mockMode() ? "mock" : "boat");
export const autoEditUploads = () =>
  choice("AUTO_EDIT_UPLOADS", ["true", "false"] as const, editorMode() === "boat" ? "true" : "false") === "true";

/** Welcome credits for a new creator: 100 edits at 5 credits each. Also the opening balance of a new Creem wallet. */
export const startingCredits = 500;

export function appUrl(path: string) {
  return new URL(path, process.env.APP_BASE_URL || "http://localhost:3000").toString();
}
