type User = { name: string; age: number };

const body = '{"name":"Ada"}'; // from a client. No age!
const user = JSON.parse(body) as User; // "as" is a promise you make, not a check
console.log(user.age); // the type says number
