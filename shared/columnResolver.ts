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
 * 
 * IMPORTANT: When multiple columns map to the same canonical field,
 * uses the LAST occurrence (highest index) to prioritize newer columns
 */
export function buildCanonicalToIndex(
  headers: string[],
  fieldMapping: FieldMapping
): Record<string, number> {
  const canonicalToIndex: Record<string, number> = {};

  // Process each entry in field mapping
  // When multiple columns map to same canonical field, keep the ONE WITH HIGHEST INDEX
  const candidateIndices: Record<string, number[]> = {};
  
  Object.entries(fieldMapping).forEach(([sheetHeader, canonicalField]) => {
    // Try to find by exact sheet header label first
    let index = headers.indexOf(sheetHeader);

    // If not found, try to find by canonical name (for custom_* columns)
    if (index === -1) {
      index = headers.indexOf(canonicalField);
    }

    if (index !== -1) {
      // Collect all indices for this canonical field
      if (!candidateIndices[canonicalField]) {
        candidateIndices[canonicalField] = [];
      }
      candidateIndices[canonicalField].push(index);
    }
  });

  // For each canonical field, use the HIGHEST index (newest/rightmost column)
  Object.entries(candidateIndices).forEach(([canonicalField, indices]) => {
    canonicalToIndex[canonicalField] = Math.max(...indices);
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
 * Identifies duplicate columns that should be merged together
 * Returns mapping of "source column to merge into target column"
 * Example: {"Примечания": "Заметки"} means merge Примечания into Заметки
 */
export function identifyDuplicateColumns(
  excelColumns: string[],
  existingMapping: FieldMapping
): Record<string, string> {
  const duplicateMerges: Record<string, string> = {};
  const canonicalToColumns: Record<string, string[]> = {};
  
  // Group Excel columns by what canonical field they map to
  for (const excelCol of excelColumns) {
    const canonicalField = findCanonicalField(excelCol);
    if (canonicalField) {
      if (!canonicalToColumns[canonicalField.canonical]) {
        canonicalToColumns[canonicalField.canonical] = [];
      }
      canonicalToColumns[canonicalField.canonical].push(excelCol);
    }
  }

  // Group existing custom columns by what they might map to
  for (const [existingCol, existingCanonical] of Object.entries(existingMapping)) {
    if (typeof existingCanonical === 'string') {
      // Check if any new Excel column should merge into this existing one
      for (const excelCol of excelColumns) {
        // Skip if already planning to merge
        if (duplicateMerges[excelCol]) continue;
        
        const excelCanonical = findCanonicalField(excelCol);
        
        // If same canonical field → merge new into existing
        if (excelCanonical && excelCanonical.canonical === existingCanonical) {
          duplicateMerges[excelCol] = existingCol;
          console.log(`[Duplicates] Will merge "${excelCol}" into "${existingCol}" (both map to ${existingCanonical})`);
        }
        
        // If both are custom and look like same thing (e.g., "Площадь" and "Квадратура") → merge
        if (!excelCanonical && existingCanonical && 
            normalizeColumnName(excelCol) !== normalizeColumnName(existingCol)) {
          // Try to find if they match the same synonym
          for (const field of CANONICAL_FIELDS) {
            const excelMatches = field.synonyms.some(syn => normalizeColumnName(syn) === normalizeColumnName(excelCol));
            const existingMatches = field.synonyms.some(syn => normalizeColumnName(syn) === normalizeColumnName(existingCol));
            
            if (excelMatches && existingMatches) {
              duplicateMerges[excelCol] = existingCol;
              console.log(`[Duplicates] Will merge custom "${excelCol}" into "${existingCol}" (same meaning)`);
              break;
            }
          }
        }
      }
    }
  }

  return duplicateMerges;
}

/**
 * Smart mapping of Excel columns to canonical fields
 * Attempts to match with standard fields first, creates custom_ only as fallback
 * IMPORTANT: Prevents duplicate mappings - each standard field can only be mapped ONCE
 * If multiple columns match the same standard field, only the FIRST one is used
 * 
 * Returns: fieldMapping, columnsToCreate, and collapseMapping (for data merging)
 */
export function smartMapExcelColumns(
  excelColumns: string[],
  existingMapping: FieldMapping
): {
  fieldMapping: FieldMapping;
  columnsToCreate: string[];
  collapseMapping?: Record<string, string>; // sourceCol → targetCol for merging data
} {
  const fieldMapping: FieldMapping = {};
  const columnsToCreate: string[] = [];
  const usedCanonicalFields = new Set<string>();
  
  // Identify which columns should be merged
  const duplicatesToMerge = identifyDuplicateColumns(excelColumns, existingMapping);

  // First pass: map all Excel columns to canonical fields
  // Each standard field can only be used ONCE - first match wins
  for (const excelCol of excelColumns) {
    // Skip if this column should be merged into another
    if (duplicatesToMerge[excelCol]) {
      console.log(`[Smart Mapping] "${excelCol}" will be MERGED into "${duplicatesToMerge[excelCol]}" - not adding to mapping`);
      continue;
    }

    // Try to find a canonical field match
    const canonicalField = findCanonicalField(excelCol);

    if (canonicalField && !usedCanonicalFields.has(canonicalField.canonical)) {
      // Found a match with standard field that's not yet used
      fieldMapping[excelCol] = canonicalField.canonical;
      usedCanonicalFields.add(canonicalField.canonical);
      console.log(`[Smart Mapping] "${excelCol}" → ${canonicalField.canonical}`);
    } else {
      // No match or field already used - it's a custom field, just map to itself
      fieldMapping[excelCol] = excelCol;
      columnsToCreate.push(excelCol);
      console.log(`[Smart Mapping] "${excelCol}" → ${excelCol} (custom)`);
    }
  }

  // Second pass: preserve ONLY custom fields from existing mappings that aren't in the new Excel
  // Do NOT preserve old standard field mappings - those are already handled in first pass
  const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);
  
  Object.entries(existingMapping).forEach(([oldCol, canonicalField]) => {
    if (typeof canonicalField === 'string' && !fieldMapping[oldCol]) {
      // Only preserve custom fields (columns that don't map to standard fields)
      const isStandardMapping = STANDARD_FIELDS.has(canonicalField);
      
      if (!isStandardMapping) {
        // It's a custom field - preserve it
        fieldMapping[oldCol] = canonicalField;
        console.log(`[Smart Mapping] "${oldCol}" → ${canonicalField} (preserved custom)`);
      }
    }
  });

  return { fieldMapping, columnsToCreate, collapseMapping: duplicatesToMerge };
}

/**
 * Merge data from duplicate columns into target columns
 * collapseMapping: {"Примечания": "Заметки"} means copy Примечания data into Заметки
 * Priority: if target already has value, keep it; otherwise use source value
 */
export function mergeColumnData(
  rows: Record<string, any>[],
  collapseMapping: Record<string, string>
): Record<string, any>[] {
  return rows.map(row => {
    const merged = { ...row };
    
    for (const [sourceCol, targetCol] of Object.entries(collapseMapping)) {
      if (sourceCol in merged && targetCol in merged) {
        // If target is empty/null, use source value
        if (!merged[targetCol] || merged[targetCol] === "" || merged[targetCol] === null) {
          merged[targetCol] = merged[sourceCol];
          console.log(`[Merge] Row merged: "${sourceCol}" (${merged[sourceCol]}) → "${targetCol}"`);
        }
        // Delete source column to avoid duplication
        delete merged[sourceCol];
      }
    }
    
    return merged;
  });
}

/**
 * Get the data type for a canonical field
 */
export function getFieldType(canonicalName: string): "text" | "number" | "date" | "money" {
  const field = CANONICAL_FIELDS.find((f) => f.canonical === canonicalName);
  return field ? field.type : "text";
}

/**
 * Detect column type based on sample values
 * Returns the most likely type for a column based on its data
 */
export function detectColumnType(values: any[]): "text" | "number" | "date" | "money" {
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
