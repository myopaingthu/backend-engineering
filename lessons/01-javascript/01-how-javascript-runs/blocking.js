const start = Date.now();
const ms = () => `${Math.round((Date.now() - start) / 100) * 100}ms`;

setTimeout(() => console.log("wanted at 100ms, ran at", ms()), 100);

// Heavy work on the only thread. The timer is ready, but nobody is free to run it.
while (Date.now() - start < 500) {}
console.log("heavy work finished at", ms());
