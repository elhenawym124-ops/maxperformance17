/**
 * What an ad account can still spend. Meta's own `balance` field is not it: that is the bill due.
 *
 * - Prepaid account: the money is only inside funding_source_details.display_string, a text
 *   whose format Meta does not document. Anything unclear is reported as unreadable, not guessed.
 * - Account with a spending limit: the limit minus what was spent against it. A limit of 0 means none.
 * - Card account: nothing is "left", so both amounts are null.
 */
const STORED_BALANCE = 20; // funding_source_details.type of a prepaid account

function toNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toLatinDigits(text) {
  return String(text || "")
    .replace(/[٠-٩]/g, (digit) => "٠١٢٣٤٥٦٧٨٩".indexOf(digit))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
}

/** The one amount in "Available Balance ($1,234.56 USD)", or null when it is not clear. */
function readDisplayedAmount(displayString) {
  const text = toLatinDigits(displayString);
  const bracketed = (text.match(/\([^()]*\)/g) || []).filter((part) => /\d/.test(part));
  if (bracketed.length > 1) return null;

  const amountText = bracketed[0] || text;
  const numbers = amountText.match(/\d+(?:[.,]\d+|[\s'’]\d{3}(?!\d))*/g) || [];
  if (numbers.length !== 1) return null;

  const number = numbers[0].replace(/[\s'’]/g, "");
  // "1.234" is 1234 in some languages and 1.234 in others.
  if (/^\d+\.\d{3}$/.test(number)) return null;

  const [, whole, fraction = "0"] = number.match(/^(.*?)(?:[.,](\d{1,2}))?$/);
  if (!/^\d+$|^\d{1,3}(,\d{3})+$|^\d{1,3}(\.\d{3})+$/.test(whole)) return null;

  const amount = Number(`${whole.replace(/[.,]/g, "")}.${fraction}`);
  return /[-−][^\d\s]{0,4}\d/.test(amountText) ? -amount : amount;
}

/**
 * isPrepaid is null when Meta does not say how the account pays (it needs the MANAGE permission).
 * A prepaid account whose prepaidLeft is null could not be read.
 */
function readMoneyLeft(account) {
  const details = account?.funding_source_details || {};
  const type = toNumber(details.type);
  const isPrepaid = type === null ? null : type === STORED_BALANCE;
  const spendCap = toNumber(account?.spend_cap);
  const amountSpent = toNumber(account?.amount_spent);

  return {
    isPrepaid,
    prepaidLeft: isPrepaid ? readDisplayedAmount(details.display_string) : null,
    capLeft: spendCap > 0 && amountSpent !== null ? (spendCap - amountSpent) / 100 : null,
  };
}

module.exports = { readDisplayedAmount, readMoneyLeft };
