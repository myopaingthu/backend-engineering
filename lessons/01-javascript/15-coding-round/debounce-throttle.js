function debounce(fn, ms) {
  let timer;
  return function (...args) {
    clearTimeout(timer); // every call cancels the previous plan
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}

function throttle(fn, ms) {
  let last = -Infinity;
  return function (...args) {
    const now = Date.now();
    if (now - last < ms) return;
    last = now;
    fn.apply(this, args);
  };
}

let searches = 0, scrolls = 0;
const search = debounce(() => searches++, 30);
const scroll = throttle(() => scrolls++, 1000);
for (let i = 0; i < 10; i++) { search(); scroll(); }
await new Promise((r) => setTimeout(r, 60));
console.log("10 calls each -> searches:", searches, "scrolls:", scrolls);
