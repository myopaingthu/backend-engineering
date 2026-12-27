console.log("arguments:", process.argv.slice(2));
console.log("have pid:", process.pid > 0, "| platform known:", typeof process.platform === "string");
console.log("memory in MB is reasonable:", process.memoryUsage().rss / 1e6 < 500);
console.log("PORT:", process.env.PORT, typeof process.env.PORT); // always text, or undefined
