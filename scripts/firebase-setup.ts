// One-time Firebase setup: `npm run firebase:setup`
// 1. Uploads the sample footage that every new creator's starter project uses.
// 2. Lets browsers PUT/GET signed URLs on the bucket (CORS) from the app's origins.
import { sampleObjectKey } from "../lib/projects/store";
import { bucket } from "../lib/firebase/admin";

const origins = [...new Set([
  process.env.APP_BASE_URL && new URL(process.env.APP_BASE_URL).origin,
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  ...(process.env.CORS_ORIGINS?.split(",").map((origin) => origin.trim()) ?? []),
].filter((origin): origin is string => Boolean(origin)))];

async function main() {
  const storage = bucket();
  console.log(`Bucket: ${storage.name}`);

  await storage.upload("public/demo/sample.mp4", { destination: sampleObjectKey, contentType: "video/mp4" });
  console.log(`Uploaded sample footage to ${sampleObjectKey}`);

  await storage.setCorsConfiguration([{
    origin: origins,
    method: ["GET", "PUT", "HEAD"],
    responseHeader: ["Content-Type", "x-goog-content-length-range"],
    maxAgeSeconds: 3600,
  }]);
  console.log(`Allowed browser uploads from: ${origins.join(", ")}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
