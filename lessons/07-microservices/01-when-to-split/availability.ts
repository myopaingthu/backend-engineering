const YEAR_HOURS = 365 * 24;
for (const services of [1, 5, 10, 30]) {
  const together = 0.999 ** services; // each one is up 99.9% of the time
  const down = (1 - together) * YEAR_HOURS;
  console.log(`${String(services).padStart(2)} services in a row: ${(together * 100).toFixed(2)}% up, about ${Math.round(down)} hours down per year`);
}
