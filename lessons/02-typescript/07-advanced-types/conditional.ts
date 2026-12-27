type IsString<T> = T extends string ? "yes" : "no";
const a: IsString<"hi"> = "yes";
const b: IsString<42> = "no";

// Given a union, the condition runs once per member. This is called distribution
type OnlyStrings<T> = T extends string ? T : never; // never vanishes from a union
const c: OnlyStrings<"x" | 1 | "y" | true> = "x"; // the type is "x" | "y"
console.log(a, b, c);
