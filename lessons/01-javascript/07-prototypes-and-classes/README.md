---
title: "Prototypes and classes"
summary: "How objects share methods, what class really creates, and when to prefer composition."
minutes: 25
asked: often
---

# 1.7 Prototypes and classes

If you create 10,000 users, you do not want 10,000 copies of the same `greet` function. JavaScript solves this with **prototypes**: every object has a hidden link to another object. When a property is missing, the engine follows the link and looks there, then the next, until the chain ends at `null`.

```js file=chain.js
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
```
```text output="node chain.js"
Rex eats: true
true false true
false true
null
```

That is all of prototypal inheritance: **read up the chain, write on the object**.

## Two words that sound the same

- `Object.getPrototypeOf(obj)` (old name `obj.__proto__`) is the **link** of an object.
- `Fn.prototype` is an ordinary object that will **become the link** of everything made with `new Fn()`.

`new User("Ada")` does four steps: create an empty object, link it to `User.prototype`, run the function with `this` set to the object, and return the object.

## class is a clean way to write it

```js file=classes.js
class Ticket {
  #secret = "QR-123"; // truly private: only code inside the class can read it
  static count = 0; // belongs to Ticket itself, not to each ticket

  constructor(event, price) {
    this.event = event;
    this.price = price;
    Ticket.count++;
  }
  get label() { return `${this.event}: $${this.price}`; } // read like a property
  scan() { return this.#secret; }
}

class VipTicket extends Ticket {
  constructor(event, price) {
    super(event, price); // must run before using `this`
    this.lounge = true;
  }
  get label() { return `VIP ${super.label}`; }
}

const vip = new VipTicket("Jazz night", 200);
console.log(vip.label, vip.scan(), Ticket.count);
console.log(vip instanceof Ticket);

// Methods are not on the object. They are shared through the prototype:
console.log(Object.keys(vip), Object.hasOwn(Ticket.prototype, "scan"));
console.log(typeof Ticket, "<- a class is a function underneath");
```
```text output="node classes.js"
VIP Jazz night: $200 QR-123 1
true
[ 'event', 'price', 'lounge' ] true
function <- a class is a function underneath
```

Classes are mostly nicer syntax over prototypes, plus some real additions: `#private` fields, `super`, always-strict code, and an error if you forget `new`.

## Inheritance or composition?

Inheritance says "a VipTicket **is a** Ticket". It is good for one level. With more, you get deep trees where a change at the top breaks things at the bottom. Composition says "a service **has a** mailer": build from small parts.

```js file=composition.js
const createBookingService = ({ save, notify }) => ({
  book(user) {
    const booking = save({ user });
    notify(`booked for ${user}`);
    return booking;
  },
});

// Parts are easy to swap, which makes this easy to test
const service = createBookingService({
  save: (b) => ({ id: 1, ...b }),
  notify: (text) => console.log("email:", text),
});
console.log(service.book("Ada"));
```
```text output="node composition.js"
email: booked for Ada
{ id: 1, user: 'Ada' }
```

## Prototype pollution

A real security problem. If your code merges untrusted JSON into an object key by key, an attacker can send `{"__proto__": {"isAdmin": true}}` and change the prototype shared by *all* objects. Protect yourself: validate input with a schema (lesson 2.6), do not write your own deep merge, and use `Map` or `Object.create(null)` for dictionaries with user-supplied keys.

## Interview questions

### How does prototypal inheritance work?
Every object has an internal link to a prototype. Reading a missing property walks up that chain until it is found or the chain ends at null. Writing always creates the property on the object itself.

### What does the new keyword do?
Creates an object, links it to the function's `prototype`, runs the function with `this` as that object, and returns it, unless the function returns another object.

### Are classes just syntactic sugar?
Mostly. Methods still live on the prototype. But `#private` fields, `super`, and the rule that classes cannot be called without `new` are more than sugar.

### What is the difference between __proto__ and prototype?
`__proto__` is the link every object has. `prototype` is a property of functions, used as the link for objects made with `new`.

### Why "favour composition over inheritance"?
Inheritance ties child classes to the internals of the parent, and you can only have one parent. Composition combines small independent parts that can be replaced and tested alone.

## Exercises

### Write myNew
Implement `myNew(Fn, ...args)` without the `new` keyword.
<details>
<summary>Show the answer</summary>

```js
function myNew(Fn, ...args) {
  const obj = Object.create(Fn.prototype);
  const result = Fn.apply(obj, args);
  return typeof result === "object" && result !== null ? result : obj;
}
```
It works for constructor functions. Real classes refuse to be called without `new`.

</details>

### Write myInstanceof
<details>
<summary>Show the answer</summary>

```js
function myInstanceof(obj, Fn) {
  for (let p = Object.getPrototypeOf(obj); p; p = Object.getPrototypeOf(p)) {
    if (p === Fn.prototype) return true;
  }
  return false;
}
```

</details>

## One-liners
- **Prototype**: "Reads walk up the prototype chain; writes stay on the object."
- **class**: "Classes are syntax over prototypes, plus real privacy with #fields."
- **new**: "Create, link, run, return."
- **Design**: "I compose small parts and rarely go more than one level of inheritance deep."

## Read more
- [MDN: Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain)
