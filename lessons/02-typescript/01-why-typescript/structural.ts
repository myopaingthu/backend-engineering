type HasName = { name: string };
const greet = (x: HasName) => `Hello ${x.name}`;

class Dog { name = "Rex"; bark() {} }
console.log(greet(new Dog())); // Dog never mentioned HasName, but it fits
console.log(greet({ name: "Ada", ...{ age: 36 } })); // extra properties are fine

// Except when you write the object directly: extra keys are then probably typos
// @ts-expect-error: 'nmae' does not exist in type HasName
greet({ name: "Ada", nmae: "Ada" });
