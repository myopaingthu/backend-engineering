import { exec, execFile } from "node:child_process";
import { promisify } from "node:util";

const filename = "photo.png; echo HACKED"; // comes from a user

const unsafe = await promisify(exec)(`echo resizing ${filename}`);
console.log(unsafe.stdout.trim()); // the shell ran a second command

const safe = await promisify(execFile)("echo", ["resizing", filename]);
console.log(safe.stdout.trim()); // just text: no shell involved
