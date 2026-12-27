const makeCoffee = (ok) =>
  new Promise((resolve, reject) => {
    setTimeout(() => (ok ? resolve("coffee") : reject(new Error("machine broken"))), 10);
  });

// The same logic twice. async/await is easier to read
await makeCoffee(true).then((c) => `${c} + sugar`).then((c) => console.log(c));

async function morning(ok) {
  try {
    const coffee = await makeCoffee(ok);
    return `${coffee} + sugar`;
  } catch (error) {
    return `tea, because: ${error.message}`;
  }
}
console.log(await morning(true));
console.log(await morning(false));
