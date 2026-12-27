const ok = (ms, v) => new Promise((r) => setTimeout(r, ms, v));
const bad = (ms, m) => new Promise((_, r) => setTimeout(() => r(new Error(m)), ms));

console.log(await Promise.all([ok(5, 1), ok(1, 2)]), "<- order of the input, not of finishing");
console.log(await Promise.all([ok(20, 1), bad(1, "boom")]).catch((e) => `all failed: ${e.message}`));
console.log((await Promise.allSettled([ok(1, 1), bad(1, "boom")])).map((r) => r.status));
console.log(await Promise.any([bad(1, "mirror 1 down"), ok(5, "mirror 2")]));
