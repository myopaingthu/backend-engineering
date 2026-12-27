import { spawn } from "node:child_process";
import { once } from "node:events";

const code = `
  process.on("SIGTERM", () => {
    console.log("got SIGTERM: finishing work, closing connections");
    process.exit(0);
  });
  setInterval(() => {}, 1000);
  console.log("running");
`;
const child = spawn(process.execPath, ["-e", code]);
child.stdout.on("data", (text) => process.stdout.write(`child: ${text}`));
await once(child.stdout, "data"); // it is up
child.kill("SIGTERM");
const [exitCode] = await once(child, "exit");
console.log("exit code:", exitCode);
