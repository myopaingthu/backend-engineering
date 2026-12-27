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
