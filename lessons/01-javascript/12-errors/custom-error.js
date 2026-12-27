class AppError extends Error {
  constructor(status, code, message, options) {
    super(message, options);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

function reserve(left) {
  if (left === 0) throw new AppError(409, "sold_out", "No tickets left");
  return "reserved";
}

try {
  reserve(0);
} catch (error) {
  if (error instanceof AppError) console.log(error.status, error.code);
  else throw error; // not ours: do not hide a bug
}
