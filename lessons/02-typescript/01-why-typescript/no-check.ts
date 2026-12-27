// Node runs this happily although the type is wrong: it only strips the notes
// @ts-expect-error: a string is not a number
const age: number = "forty";
console.log(typeof age);
