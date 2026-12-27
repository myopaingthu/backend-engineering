const animal = { eats: true, describe() { return `${this.name} eats: ${this.eats}`; } };
const dog = Object.create(animal); // dog's hidden link points to animal
dog.name = "Rex";

console.log(dog.describe()); // not on dog, found on animal. `this` is still dog
console.log(Object.hasOwn(dog, "name"), Object.hasOwn(dog, "eats"), "eats" in dog);

// Writing never follows the chain: it creates the property on dog itself
dog.eats = false;
console.log(dog.eats, animal.eats);

// The end of every chain
console.log(Object.getPrototypeOf(Object.prototype));
