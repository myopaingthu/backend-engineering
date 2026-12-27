console.log(typeof "hi", typeof 42, typeof 10n, typeof true, typeof undefined, typeof Symbol());
console.log(typeof {}, typeof [], typeof (() => {}));

// Two answers that are famously odd
console.log(typeof null, "<- a mistake from 1995 that can never be fixed");
console.log(typeof NaN, "<- NaN means 'not a valid number' but is of type number");

// So check properly
console.log(Array.isArray([]), null === null, Number.isNaN(NaN));
