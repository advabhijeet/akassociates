// Exact INR amounts; all values returned in integer paise.
// Never accept binary floating-point rupee input or silently round.
const LIMIT = BigInt(Number.MAX_SAFE_INTEGER);
function checked(value) {
  if (value > LIMIT || value < -LIMIT) throw new RangeError("Amount out of range");
  return Number(value);
}
export function parseINRPaise(value) {
  if (typeof value !== "string" || value.length > 18 ||
      !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(value))
    throw new TypeError("Invalid INR amount");
  const [whole, fraction = ""] = value.split(".");
  return checked(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")));
}
export function sumPaise(values) {
  if (!Array.isArray(values)) throw new TypeError("Expected paise array");
  let total = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value)) throw new TypeError("Invalid paise");
    total += BigInt(value);
  }
  return checked(total);
}
export function formatINRPaise(value) {
  if (!Number.isSafeInteger(value)) throw new TypeError("Invalid paise");
  const n = BigInt(value), abs = n < 0n ? -n : n;
  return (n < 0n ? "-" : "") + (abs / 100n).toString() + "." +
    (abs % 100n).toString().padStart(2, "0");
}
// Civil dates, not UTC timestamps. No timezone conversion of posted dates.
export function indianFinancialYear(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new TypeError("Invalid civil date");
  const [year, month, day] = date.split("-").map(Number);
  if (year < 1900 || year > 9998 || month < 1 || month > 12)
    throw new RangeError("Invalid civil date");
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > days[month - 1]) throw new RangeError("Invalid civil date");
  const startYear = month >= 4 ? year : year - 1;
  return {startYear, endYear: startYear + 1,
    startDate: startYear + "-04-01", endDate: (startYear + 1) + "-03-31"};
}
