// Exchange rates (November 2025) - Central Bank of Russia rates
// Last updated: November 2025
// NOTE: These are approximate rates and should be updated regularly
const EXCHANGE_RATES: Record<string, Record<string, number>> = {
  RUB: {
    RUB: 1,
    USD: 0.0128,      // 1 RUB ≈ 0.0128 USD (1 USD ≈ 78 RUB)
    EUR: 0.0118,      // 1 RUB ≈ 0.0118 EUR (1 EUR ≈ 85 RUB)
    GBP: 0.010,       // 1 RUB ≈ 0.010 GBP (1 GBP ≈ 100 RUB)
    JPY: 2.0,         // 1 RUB ≈ 2.0 JPY
    CNY: 0.090,       // 1 RUB ≈ 0.090 CNY (1 CNY ≈ 11.1 RUB)
    KZT: 6.3,
  },
  USD: {
    RUB: 78,
    USD: 1,
    EUR: 0.92,        // 1 USD ≈ 0.92 EUR
    GBP: 0.78,        // 1 USD ≈ 0.78 GBP
    JPY: 156,         // 1 USD ≈ 156 JPY
    CNY: 7.05,        // 1 USD ≈ 7.05 CNY
    KZT: 343,
  },
  EUR: {
    RUB: 85,
    USD: 1.09,
    EUR: 1,
    GBP: 0.85,        // 1 EUR ≈ 0.85 GBP
    JPY: 170,         // 1 EUR ≈ 170 JPY
    CNY: 7.65,        // 1 EUR ≈ 7.65 CNY
    KZT: 373,
  },
  GBP: {
    RUB: 100,
    USD: 1.28,
    EUR: 1.18,
    GBP: 1,
    JPY: 200,         // 1 GBP ≈ 200 JPY
    CNY: 9,           // 1 GBP ≈ 9 CNY
    KZT: 439,
  },
  JPY: {
    RUB: 0.5,
    USD: 0.0064,
    EUR: 0.0059,
    GBP: 0.005,
    JPY: 1,
    CNY: 0.045,       // 1 JPY ≈ 0.045 CNY
    KZT: 2.2,
  },
  CNY: {
    RUB: 11.1,
    USD: 0.142,
    EUR: 0.131,
    GBP: 0.111,
    JPY: 22.2,
    CNY: 1,
    KZT: 48.9,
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
