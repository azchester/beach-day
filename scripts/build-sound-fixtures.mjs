import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const renderer = fileURLToPath(new URL("./render-game-speech.py", import.meta.url));
execFileSync(process.env.PYTHON || "python3",
  [renderer, "--bank", "sound-hunt", ...process.argv.slice(2)], { stdio: "inherit" });
