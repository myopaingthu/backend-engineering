/** The "portion" idea: fewer trips to the shared store */
let sharedTokens = 100, trips = 0;
const takeFromStore = async (n: number) => { trips++; const got = Math.min(n, sharedTokens); sharedTokens -= got; return got; };

function createServerLimiter(portion: number) {
  let local = 0, empty = false;
  let refill: Promise<void> | null = null; // single flight again
  return async (): Promise<boolean> => {
    if (empty) return false; // remember "nothing left" until the next window
    while (local === 0) {
      refill ??= takeFromStore(portion).then((got) => { local = got; empty = got === 0; }).finally(() => { refill = null; });
      await refill;
      if (empty) return false;
    }
    local--;
    return true;
  };
}
for (const portion of [1, 10]) {
  sharedTokens = 100; trips = 0;
  const servers = [1, 2, 3, 4].map(() => createServerLimiter(portion));
  let allowed = 0;
  for (let i = 0; i < 200; i++) if (await servers[i % 4]!()) allowed++;
  console.log(`portion ${portion}: ${allowed} of 200 allowed, ${trips} trips to the store`);
}
