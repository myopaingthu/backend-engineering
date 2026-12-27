import { Piscina } from "piscina";

const pool = new Piscina({
  filename: new URL("./hash-task.js", import.meta.url).href,
  maxThreads: 2, // about one per CPU core
  maxQueue: 100, // refuse work instead of collecting it forever
});
console.log(await Promise.all([10_000, 20_000, 30_000].map((n) => pool.run(n))));
await pool.close();
