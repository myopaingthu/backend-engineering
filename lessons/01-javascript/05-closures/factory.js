// requireRole("admin") returns a function that remembers "admin"
const requireRole = (role) => (request) =>
  request.user?.role === role ? "allowed" : `needs role: ${role}`;

const adminOnly = requireRole("admin");
console.log(adminOnly({ user: { role: "admin" } }));
console.log(adminOnly({ user: { role: "guest" } }));
