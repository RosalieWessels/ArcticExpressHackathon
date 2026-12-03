export function mockMode() {
  return process.env.MOCK_MODE === undefined || process.env.MOCK_MODE === "true";
}

export function appUrl(path: string) {
  return new URL(path, process.env.APP_BASE_URL || "http://localhost:3000").toString();
}
