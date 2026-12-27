const wait = (ms, value) => new Promise((r) => setTimeout(r, ms, value));
const time = async (label, fn) => {
  const start = Date.now();
  await fn();
  console.log(label, `about ${Math.round((Date.now() - start) / 50) * 50}ms`);
};

await time("in a row:", async () => {
  const user = await wait(100, "user");
  const events = await wait(100, "events");
  const ads = await wait(100, "ads");
});
await time("together:", async () => {
  const [user, events, ads] = await Promise.all([wait(100, "user"), wait(100, "events"), wait(100, "ads")]);
});
