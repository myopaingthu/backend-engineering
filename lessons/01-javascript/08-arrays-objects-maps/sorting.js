const numbers = [10, 9, 1];
console.log(numbers.toSorted()); // sorts as TEXT by default: "1" < "10" < "9"
console.log(numbers.toSorted((a, b) => a - b)); // always pass a compare function
console.log(numbers); // untouched
