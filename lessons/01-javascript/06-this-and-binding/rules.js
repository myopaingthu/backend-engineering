function whoAmI() { return this?.name ?? String(this); }

const user = { name: "Ada", whoAmI };

// 1. new: `this` is the fresh object
function User(name) { this.name = name; }
console.log(new User("Grace").name);

// 2. call / apply / bind: you choose
console.log(whoAmI.call({ name: "Linus" }));

// 3. object before the dot
console.log(user.whoAmI());

// 4. a plain call: undefined (in modules and strict mode)
const lost = user.whoAmI;
console.log(lost());
