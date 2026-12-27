---
title: "Processes, signals and configuration"
summary: "Environment variables, exit codes, Ctrl+C, and running other programs safely."
minutes: 20
asked: sometimes
---

# 3.6 Processes, signals and configuration

A running program is a **process**. The `process` object is your connection to the operating system.

```js file=info.js
console.log("arguments:", process.argv.slice(2));
console.log("have pid:", process.pid > 0, "| platform known:", typeof process.platform === "string");
console.log("memory in MB is reasonable:", process.memoryUsage().rss / 1e6 < 500);
console.log("PORT:", process.env.PORT, typeof process.env.PORT); // always text, or undefined
```
```text output="PORT=8080 node info.js hello --fast"
arguments: [ 'hello', '--fast' ]
have pid: true | platform known: true
memory in MB is reasonable: true
PORT: 8080 string
```

## Configuration comes from the environment

The same code runs on your laptop, in testing and in production. Only the settings differ, so they must live *outside* the code. This is a rule of the "twelve-factor app".

1. **Validate at startup.** A missing `DATABASE_URL` should stop the program immediately with a clear message, not cause a strange error at 3 a.m.
2. **Read `process.env` in one file.** Everything else imports a typed `config` object.
3. **Never commit secrets.** Commit `.env.example` with fake values. In production, use the secret store of your platform.

```bash
node --env-file=.env app.ts     # Node reads .env files itself, no package needed
```

If a secret was ever committed, deleting the file is not enough, because it stays in the git history. **Replace the secret.**

## Exit codes and signals

A process ends with a number: `0` means success, anything else means failure. CI systems and Docker depend on it.

The operating system talks to a process with **signals**:

| Signal | Meaning | Can you handle it? |
| --- | --- | --- |
| `SIGINT` | Ctrl+C | yes |
| `SIGTERM` | "please stop": sent by Docker, Kubernetes, systemd | yes: clean up, then exit |
| `SIGKILL` | "stop now" | no |

```js file=signals.js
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
```
```text output="node signals.js"
child: running
child: got SIGTERM: finishing work, closing connections
exit code: 0
```

Without a handler, SIGTERM ends Node at once, in the middle of whatever it was doing. Lesson 6.7 builds a complete graceful shutdown.

## Running other programs

| Function | Use |
| --- | --- |
| `execFile` | run a program, get its output as text |
| `spawn` | long-running or large output, as streams |
| `exec` | runs a line through a shell. **Dangerous with user input** |
| `fork` | another Node script, with a message channel |

```js file=injection.js
import { exec, execFile } from "node:child_process";
import { promisify } from "node:util";

const filename = "photo.png; echo HACKED"; // comes from a user

const unsafe = await promisify(exec)(`echo resizing ${filename}`);
console.log(unsafe.stdout.trim()); // the shell ran a second command

const safe = await promisify(execFile)("echo", ["resizing", filename]);
console.log(safe.stdout.trim()); // just text: no shell involved
```
```text output="node injection.js"
resizing photo.png
HACKED
resizing photo.png; echo HACKED
```

This attack is **command injection**. Pass arguments as an array, and never build a command from strings.

## In TicketRush
[`config.ts`](../../../app/src/config.ts) refuses to start in production with the development secret.

## Interview questions

### How do you manage configuration and secrets?
Environment variables, validated with a schema at startup and read in one module. Secrets come from a secret manager or the platform, never from the repository. If one leaks, I rotate it.

### What is the difference between SIGTERM and SIGKILL?
SIGTERM is a request that the process can handle to finish its work. SIGKILL ends it immediately and cannot be caught. Kubernetes sends SIGTERM, waits 30 seconds by default, and then sends SIGKILL.

### exec versus spawn?
`exec` starts a shell and collects all output in memory. `spawn` starts the program directly and streams its output. With user input, I use `execFile` or `spawn` with an array of arguments, to avoid command injection.

### Why should you avoid process.exit() in the middle of the code?
It ends the process immediately. Pending writes, such as logs, may be lost. Better: set `process.exitCode`, close resources, and let the process end by itself, or exit at the end of a shutdown routine.

## Exercises

### Validate config
Write `loadConfig(env)` that requires `DATABASE_URL`, defaults `PORT` to 3000, and reports *all* problems at once.
<details>
<summary>Show the answer</summary>

```ts
const Env = z.object({ DATABASE_URL: z.url(), PORT: z.coerce.number().int().default(3000) });
export function loadConfig(env: NodeJS.ProcessEnv) {
  const r = Env.safeParse(env);
  if (!r.success) throw new Error(z.prettifyError(r.error));
  return r.data;
}
```
Taking `env` as a parameter makes it easy to test.

</details>

## One-liners
- **Config**: "Config lives in the environment, is validated at startup, and is read in one place."
- **Signals**: "SIGTERM is a request, SIGKILL is not."
- **Injection**: "Arguments go in an array, never into a shell string."

## Read more
- [The twelve-factor app: Config](https://12factor.net/config)
