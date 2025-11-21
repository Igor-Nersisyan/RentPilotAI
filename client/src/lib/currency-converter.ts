// Exchange rates (November 2025) - Central Bank of Russia rates
// Last updated: November 2025
// NOTE: These are approximate rates and should be updated regularly
const EXCHANGE_RATES: Record<string, Record<string, number>> = {
  RUB: {
    RUB: 1,
    USD: 0.0098,      // 1 RUB ≈ 0.0098 USD (1 USD ≈ 102 RUB)
    EUR: 0.0092,      // 1 RUB ≈ 0.0092 EUR (1 EUR ≈ 109 RUB)
    GBP: 0.0078,      // 1 RUB ≈ 0.0078 GBP (1 GBP ≈ 128 RUB)
    JPY: 1.55,        // 1 RUB ≈ 1.55 JPY
    CNY: 0.070,       // 1 RUB ≈ 0.070 CNY (1 CNY ≈ 14.3 RUB)
    KZT: 4.8,
  },
  USD: {
    RUB: 102,
    USD: 1,
    EUR: 0.93,        // 1 USD ≈ 0.93 EUR
    GBP: 0.79,        // 1 USD ≈ 0.79 GBP
    JPY: 158,         // 1 USD ≈ 158 JPY
    CNY: 7.1,         // 1 USD ≈ 7.1 CNY
    KZT: 437,
  },
  EUR: {
    RUB: 109,
    USD: 1.08,
    EUR: 1,
    GBP: 0.85,        // 1 EUR ≈ 0.85 GBP
    JPY: 170,         // 1 EUR ≈ 170 JPY
    CNY: 7.65,        // 1 EUR ≈ 7.65 CNY
    KZT: 475,
  },
  GBP: {
    RUB: 128,
    USD: 1.27,
    EUR: 1.18,
    GBP: 1,
    JPY: 200,         // 1 GBP ≈ 200 JPY
    CNY: 9,           // 1 GBP ≈ 9 CNY
    KZT: 559,
  },
  JPY: {
    RUB: 0.645,
    USD: 0.0063,
    EUR: 0.0059,
    GBP: 0.005,
    JPY: 1,
    CNY: 0.045,       // 1 JPY ≈ 0.045 CNY
    KZT: 2.8,
  },
  CNY: {
    RUB: 14.3,
    USD: 0.14,
    EUR: 0.13,
    GBP: 0.11,
    JPY: 22.2,
    CNY: 1,
    KZT: 62,
  },
  KZT: {
    RUB: 0.21,
    USD: 0.0023,
    EUR: 0.0021,
    GBP: 0.0018,
    JPY: 0.36,
    CNY: 0.016,
    KZT: 1,
  },
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: "₽",
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  CNY: "¥",
  KZT: "₸",
};

export function convertCurrency(amount: number, fromCurrency: string, toCurrency: string): number {
  if (fromCurrency === toCurrency) return amount;
  const rate = EXCHANGE_RATES[fromCurrency]?.[toCurrency] || 1;
  return Math.round(amount * rate * 100) / 100;
}

export function formatCurrency(amount: number, currency: string = "RUB"): string {
  const symbol = CURRENCY_SYMBOLS[currency] || currency;
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getCurrencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency] || currency;
}
