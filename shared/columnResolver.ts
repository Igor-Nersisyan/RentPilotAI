import { FieldMapping } from "./schema";

/**
 * Canonical field definition with synonyms and data type
 */
export interface CanonicalField {
  canonical: string; // Canonical field name (e.g., "address", "tenant")
  type: "text" | "number" | "date" | "money";
  synonyms: string[]; // Possible column names in different languages
}

/**
 * Registry of all standard property fields with their synonyms
 */
export const CANONICAL_FIELDS: CanonicalField[] = [
  {
    canonical: "id",
    type: "text",
    synonyms: ["id", "ID", "№", "Номер", "Number"],
  },
  {
    canonical: "address",
    type: "text",
    synonyms: ["address", "Address", "Адрес", "Объект", "Помещение", "Property", "Место", "Локация", "Расположение"],
  },
  {
    canonical: "tenant",
    type: "text",
    synonyms: ["tenant", "Tenant", "Арендатор", "Жилец", "Наниматель", "Квартиросъёмщик", "Собственник", "ФИО", "Имя"],
  },
  {
    canonical: "contractDate",
    type: "date",
    synonyms: ["contractDate", "Contract Date", "Дата договора", "Дата контракта", "Договор", "Дата начала", "Начало контракта"],
  },
  {
    canonical: "rentAmount",
    type: "number",
    synonyms: ["rentAmount", "Rent Amount", "Сумма аренды", "Арендная плата", "Оплата", "Тариф", "Сумма", "Стоимость"],
  },
  {
    canonical: "paymentDueDate",
    type: "date",
    synonyms: ["paymentDueDate", "Payment Due Date", "Дата оплаты", "Срок оплаты", "Оплатить до", "Дедлайн", "Сроки"],
  },
  {
    canonical: "paymentStatus",
    type: "text",
    synonyms: ["paymentStatus", "Payment Status", "Статус оплаты", "Статус платежа", "Статус", "Состояние"],
  },
  {
    canonical: "lastPaymentDate",
    type: "date",
    synonyms: ["lastPaymentDate", "Last Payment Date", "Дата последнего платежа", "Последний платёж", "Последняя оплата", "Дата платежа"],
  },
  {
    canonical: "notes",
    type: "text",
    synonyms: ["notes", "Notes", "Заметки", "Примечания", "Комментарии", "Remarks", "Описание", "Замечания"],
  },
];

/**
 * Normalize a column name by removing extra spaces and converting to lowercase
 */
function normalizeColumnName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Try to find a canonical field that matches the given column name
 * Returns the canonical field name if found, otherwise null
 */
export function findCanonicalField(columnName: string): CanonicalField | null {
  const normalized = normalizeColumnName(columnName);
  
  for (const field of CANONICAL_FIELDS) {
    // Check if column name matches any synonym
    for (const synonym of field.synonyms) {
      if (normalizeColumnName(synonym) === normalized) {
        return field;
      }
    }
  }
  
  return null;
}

/**
 * Build a mapping from canonical field names to column indices
 * This resolver handles:
 * 1. Exact matches with sheet header labels
 * 2. Canonical field names (e.g., custom_Заметки)
 * 3. Synonyms (e.g., "Примечания" -> "notes", "Адрес" -> "address")
 */
export function buildCanonicalToIndex(
  headers: string[],
  fieldMapping: FieldMapping
): Record<string, number> {
  const canonicalToIndex: Record<string, number> = {};

  // Process each entry in field mapping
  Object.entries(fieldMapping).forEach(([sheetHeader, canonicalField]) => {
    // Try to find by exact sheet header label first
    let index = headers.findIndex((h) => h === sheetHeader);

    // If not found, try to find by canonical name (for custom_* columns)
    if (index === -1) {
      index = headers.findIndex((h) => h === canonicalField);
    }

    if (index !== -1) {
      canonicalToIndex[canonicalField] = index;
    }
  });

  // For each canonical field in the registry, try to find it by synonyms
  CANONICAL_FIELDS.forEach((field) => {
    // Skip if already mapped
    if (canonicalToIndex[field.canonical] !== undefined) {
      return;
    }

    // Try to find by any synonym
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      if (!header) continue;

      const normalized = normalizeColumnName(header);
      
      // Check if this header matches any synonym of this canonical field
      for (const synonym of field.synonyms) {
        if (normalizeColumnName(synonym) === normalized) {
          canonicalToIndex[field.canonical] = i;
          console.log(`[Column Resolver] Matched "${header}" → ${field.canonical} (via synonym)`);
          return;
        }
      }
    }
  });

  return canonicalToIndex;
}

/**
 * Smart mapping of Excel columns to canonical fields
 * Attempts to match with standard fields first, creates custom_ only as fallback
 * Replaces old mappings for standard fields when better matches are found
 */
export function smartMapExcelColumns(
  excelColumns: string[],
  existingMapping: FieldMapping
): {
  fieldMapping: FieldMapping;
  columnsToCreate: string[];
} {
  const fieldMapping: FieldMapping = {};
  const columnsToCreate: string[] = [];
  const usedCanonicalFields = new Set<string>();

  // First pass: map all Excel columns to canonical fields
  for (const excelCol of excelColumns) {
    // Try to find a canonical field match
    const canonicalField = findCanonicalField(excelCol);

    if (canonicalField && !usedCanonicalFields.has(canonicalField.canonical)) {
      // Found a match with standard field that's not yet used
      fieldMapping[excelCol] = canonicalField.canonical;
      usedCanonicalFields.add(canonicalField.canonical);
      console.log(`[Smart Mapping] "${excelCol}" → ${canonicalField.canonical}`);
    } else {
      // No match or field already used - create custom field
      const customFieldName = `custom_${excelCol}`;
      fieldMapping[excelCol] = customFieldName;
      columnsToCreate.push(customFieldName);
      console.log(`[Smart Mapping] "${excelCol}" → ${customFieldName} (custom)`);
    }
  }

  // Second pass: preserve existing custom field mappings that aren't in the new Excel
  // This ensures we don't lose previously created custom fields
  Object.entries(existingMapping).forEach(([oldCol, canonicalField]) => {
    // Only preserve if:
    // 1. It's a custom field
    // 2. The column name is not in the new Excel import
    // 3. The column name doesn't match any standard field synonym
    const isStandardField = findCanonicalField(oldCol) !== null;
    
    if (typeof canonicalField === 'string' && 
        canonicalField.startsWith('custom_') && 
        !fieldMapping[oldCol] &&
        !isStandardField) {
      fieldMapping[oldCol] = canonicalField;
      console.log(`[Smart Mapping] "${oldCol}" → ${canonicalField} (preserved custom)`);
    }
  });

  return { fieldMapping, columnsToCreate };
}

/**
 * Get the data type for a canonical field
 */
export function getFieldType(canonicalName: string): "text" | "number" | "date" | "money" {
  const field = CANONICAL_FIELDS.find((f) => f.canonical === canonicalName);
  return field ? field.type : "text";
}

/**
 * Infer data type from field name using semantic analysis
 * This is the primary method for custom fields - uses field name to determine type
 * before analyzing data values
 */
export function inferTypeFromFieldName(fieldName: string): "text" | "number" | "date" | "money" | null {
  if (!fieldName) return null;
  
  const normalized = normalizeColumnName(fieldName);
  
  // Money-related keywords (в русском и английском)
  const moneyKeywords = [
    // русский
    'тариф', 'цена', 'стоимость', 'сумма', 'оплата', 'платёж', 'взнос', 'пошлина',
    'расход', 'доход', 'счёт', 'денег', 'рубль', 'руб', 'копейка', 'плата', 'заработ',
    'премия', 'бонус', 'штраф', 'комиссия', 'сбор', 'налог', 'взнос', 'потребление',
    'тарифная', 'коммунальн', 'арендн', 'скважин', 'холод', 'горяч', 'электро',
    // английский
    'price', 'cost', 'amount', 'payment', 'charge', 'fee', 'rate', 'tariff', 'salary',
    'revenue', 'expense', 'total', 'rent', 'utility', 'invoice', 'bill', 'balance',
  ];
  
  // Date-related keywords
  const dateKeywords = [
    // русский
    'дата', 'день', 'когда', 'время', 'до', 'с', 'по', 'период', 'срок', 'начало',
    'конец', 'проверк', 'осмотр', 'контроль', 'поверк', 'ревизи', 'аудит', 'годовщин',
    'выпуск', 'рождени', 'создани', 'открыти', 'закрыти', 'регистр', 'истечени',
    // английский
    'date', 'day', 'time', 'period', 'from', 'to', 'start', 'end', 'birth', 'created',
    'registered', 'expires', 'deadline', 'due', 'inspection', 'audit', 'anniversary',
  ];
  
  // Number-related keywords (NOT money, NOT date)
  const numberKeywords = [
    // русский
    'количество', 'кол-во', 'число', 'номер', 'площадь', 'объём', 'вес', 'высот',
    'ширин', 'длин', 'ком', 'комнат', 'этаж', 'уровень', 'поря', 'по/п', 'п/п',
    'проц', 'процент', 'ставк', 'налог', 'вычет', 'скид', 'жильц', 'человек', 'люд',
    'аналит', 'квартир', 'паркинг', 'место', 'степен', 'рейтинг', 'баль', 'оценк',
    'порядк', 'порядков', 'класс', 'категор', 'группа', 'каталог', 'уровень',
    // английский
    'quantity', 'count', 'number', 'area', 'volume', 'weight', 'height', 'width',
    'length', 'rooms', 'floor', 'level', 'percentage', 'percent', 'people', 'rate',
  ];
  
  // Check for money keywords
  for (const keyword of moneyKeywords) {
    if (normalized.includes(keyword)) {
      return 'money';
    }
  }
  
  // Check for date keywords
  for (const keyword of dateKeywords) {
    if (normalized.includes(keyword)) {
      return 'date';
    }
  }
  
  // Check for number keywords
  for (const keyword of numberKeywords) {
    if (normalized.includes(keyword)) {
      return 'number';
    }
  }
  
  return null; // Cannot determine from name, analyze values instead
}

/**
 * Detect column type based on field name and sample values
 * First tries to infer from field name (for custom fields), then analyzes data values
 * Returns the most likely type for a column based on its semantic meaning and data
 */
export function detectColumnType(values: any[], fieldName?: string): "text" | "number" | "date" | "money" {
  // First: Try to infer from field name (primary method for custom fields)
  if (fieldName) {
    const typeFromName = inferTypeFromFieldName(fieldName);
    if (typeFromName) {
      console.log(`[Type Detection] Field "${fieldName}" → ${typeFromName} (from field name)`);
      return typeFromName;
    }
  }
  if (!values || values.length === 0) return "text";
  
  // Filter out empty values
  const nonEmptyValues = values.filter(v => v !== null && v !== undefined && v !== "");
  if (nonEmptyValues.length === 0) return "text";

  // Sample first 20 values for analysis
  const sample = nonEmptyValues.slice(0, Math.min(20, nonEmptyValues.length));
  
  let numberCount = 0;
  let dateCount = 0;
  let moneyCount = 0;

  for (const value of sample) {
    const str = String(value).trim();
    
    // Check if it looks like a date (YYYY-MM-DD, DD.MM.YYYY, DD/MM/YYYY)
    if (/^\d{4}-\d{2}-\d{2}$|^\d{2}\.\d{2}\.\d{4}$|^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
      dateCount++;
      continue;
    }
    
    // Check if it's an Excel date serial (typically 5 digits like 44000+)
    // Excel dates are numbers between ~1 and ~50000 (representing days since 1900)
    if (/^\d{1,5}$/.test(str)) {
      const num = Number(str);
      if (num >= 1 && num <= 60000) {
        dateCount++;
        continue;
      }
    }
    
    // Check if it looks like money (must have explicit currency symbol or currency code)
    // Only matches if there's a clear currency indicator - NOT just any formatted number
    if (/[₽$€£¥]\s*[\d,.\s]+|[\d,.\s]*[₽$€£¥]|^\d+\s*(?:руб|rub|usd|eur|gbp|yen|cny)\s*$/.test(str)) {
      moneyCount++;
      continue;
    }
    
    // Check if it's a number (including decimals)
    if (!isNaN(Number(str)) && str !== '') {
      numberCount++;
      continue;
    }
  }
  
  // Calculate percentages
  const total = sample.length;
  const datePercentage = (dateCount / total) * 100;
  const numberPercentage = (numberCount / total) * 100;
  const moneyPercentage = (moneyCount / total) * 100;
  
  // Decision logic based on percentages - strict thresholds to avoid false positives
  if (datePercentage >= 50) return "date";
  if (moneyPercentage >= 50) return "money";
  if (numberPercentage >= 50) return "number";
  
  // If no clear majority, check which is most likely
  // Prefer: date > money > number (to avoid misidentifying numbers as money)
  if (dateCount > moneyCount && dateCount > numberCount && dateCount > 0) return "date";
  if (moneyCount > numberCount && moneyCount > 0) return "money";
  if (numberCount > 0) return "number";
  
  return "text";
}

/**
 * Check if a value is compatible with the target field type
 */
export function isValueCompatible(value: any, canonicalName: string): boolean {
  const fieldType = getFieldType(canonicalName);

  if (value === null || value === undefined || value === "") {
    return true; // Empty values are always compatible
  }

  switch (fieldType) {
    case "number":
      return !isNaN(Number(value));
    case "date":
      // Simple date check - can be improved
      return !isNaN(Date.parse(String(value)));
    case "text":
    default:
      return true;
  }
}
