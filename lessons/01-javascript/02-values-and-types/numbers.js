console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3);
console.log(Number.MAX_SAFE_INTEGER, 9007199254740992 === 9007199254740993);

// Money: count cents, as whole numbers
const totalCents = 1999 * 3;
console.log((totalCents / 100).toFixed(2));

// Turning text into numbers
console.log(Number("42"), Number(""), Number("4px"), Number.parseInt("4px", 10));
