import { runBoatFile } from "../lib/editing/boat";

async function main() {
  const args = process.argv.slice(2);
  const preset = args[0] === "--claude" ? "claude" : args[0] === "--animate" ? "animate" : "baseline";
  if (preset !== "baseline") args.shift();
  if (args[0] === "--from-env" && (args.length === 3 || (args.length === 5 && args[3] === "--reference-env"))) {
    const url = process.env[args[1]];
    if (!url) throw new Error(`Set ${args[1]} to a downloadable HTTPS media URL.`);
    const referenceUrl = args[4] ? process.env[args[4]] : undefined;
    if (args[4] && !referenceUrl) throw new Error(`Set ${args[4]} to a downloadable HTTPS reference URL.`);
    console.log("Rendered video:", await runBoatFile({ url, referenceUrl }, args[2], preset));
    return;
  }
  if (args.length !== 2) {
    throw new Error("Usage: npm run edit:boat -- [--animate] <input.mp4> <new-output.mp4> or [--animate|--claude] --from-env <variable> <new-output.mp4> [--reference-env <variable>]");
  }
  console.log("Rendered video:", await runBoatFile({ path: args[0] }, args[1], preset));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Boat edit failed.");
  process.exitCode = 1;
});
