type MyPartial<T> = { [K in keyof T]?: T[K] };
type MyReadonly<T> = { readonly [K in keyof T]: T[K] };
type MyPick<T, K extends keyof T> = { [P in K]: T[P] };

// Your own: turn each field into a function that checks it
type Validators<T> = { [K in keyof T]: (value: T[K]) => boolean };
const check: Validators<{ name: string; age: number }> = {
  name: (v) => v.length > 0, // v is string
  age: (v) => v >= 18, // v is number
};
console.log(check.name("Ada"), check.age(12));

const p: MyPartial<{ a: number }> = {};
const q: MyPick<{ a: number; b: string }, "b"> = { b: "x" };
console.log(p, q);
