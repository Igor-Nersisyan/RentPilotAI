// Exchange rates (you can update these from a real API later)
const EXCHANGE_RATES: Record<string, Record<string, number>> = {
  RUB: {
    RUB: 1,
    USD: 0.011,
    EUR: 0.010,
    KZT: 4.8,
  },
  USD: {
    RUB: 91,
    USD: 1,
    EUR: 0.92,
    KZT: 437,
  },
  EUR: {
    RUB: 99,
    USD: 1.09,
    EUR: 1,
    KZT: 475,
  },
  KZT: {
    RUB: 0.21,
    USD: 0.0023,
    EUR: 0.0021,
    KZT: 1,
  },
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: "₽",
  USD: "$",
  EUR: "€",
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
