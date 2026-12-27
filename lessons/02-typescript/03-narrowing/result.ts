type PaymentResult =
  | { status: "paid"; ref: string }
  | { status: "declined"; reason: string }
  | { status: "pending" };

function message(result: PaymentResult): string {
  switch (result.status) {
    case "paid": return `Thank you! Reference ${result.ref}`; // ref exists only here
    case "declined": return `Sorry: ${result.reason}`;
    case "pending": return "Still working on it";
    default: return result satisfies never; // see below
  }
}
console.log(message({ status: "paid", ref: "p_1" }));
console.log(message({ status: "declined", reason: "no funds" }));
