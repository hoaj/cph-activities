// What a public text may not carry on: e-mail addresses and phone numbers.
const EMAIL = /[\p{L}\p{N}._+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** Eight digits, whole, in pairs or in fours, with or without +45; not a date (05.12.2026), a pair of times (10.30 12.30, 1000-1600) or of years (2025-2026). */
const PHONE = /(?<![\d/=.,-])(?:(?:\+|00)45[ .-]?)?(?!\d\d\.\d\d\.(?:19|20)\d\d(?!\d))(?!(?:19|20)\d\d[ .\/–-](?:19|20)\d\d(?!\d))(?!(?:[01]\d|2[0-3])[0-5]\d[–-](?:[01]\d|2[0-3])[0-5]\d(?!\d))(?:\d{2}([ .-]?)\d{2}\1\d{2}\1\d{2}|\d{4}[ .-]?\d{4}|\d{2}[ .-]?\d{3}[ .-]?\d{3})(?![\d/]|[.,]\d)/g;

export const withoutContacts = (text: string): string => text.replace(EMAIL, "[e-mail]").replace(PHONE, "[telefon]");
