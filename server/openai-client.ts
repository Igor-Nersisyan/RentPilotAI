// OpenRouter integration (compatible with OpenAI SDK)
import OpenAI from "openai";
import pRetry from "p-retry";

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY_UII;

if (!OPENROUTER_API_KEY) {
  console.warn("⚠️  OPENROUTER_API_KEY_UII не установлен. AI функции не будут работать.");
}

const openai = new OpenAI({
  apiKey: OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
});

// Helper function to check if error is rate limit or quota violation
function isRateLimitError(error: any): boolean {
  const errorMsg = error?.message || String(error);
  return (
    errorMsg.includes("429") ||
    errorMsg.includes("RATELIMIT_EXCEEDED") ||
    errorMsg.toLowerCase().includes("quota") ||
    errorMsg.toLowerCase().includes("rate limit")
  );
}

// Process text with AI and return structured response
// Returns either single action or array of actions
export async function processTextWithAI(
  message: string,
  fieldMapping?: Record<string, string>,
  allProperties?: Array<any>, // Вся таблица для контекста
  fieldTypesMapping?: Record<string, string>, // Field type information
): Promise<any> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY_UII не настроен");
  }

  return await pRetry(
    async () => {
      try {
        // Получаем текущее время по московскому часовому поясу
        const moscowTime = new Date().toLocaleString('ru-RU', {
          timeZone: 'Europe/Moscow',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          weekday: 'long'
        });

        // Получаем день недели отдельно для удобства
        const weekday = new Date().toLocaleDateString('ru-RU', {
          timeZone: 'Europe/Moscow',
          weekday: 'long'
        });

        // Получаем дату в формате YYYY-MM-DD для использования в вычислениях
        const moscowDate = new Date().toLocaleDateString('en-CA', {
          timeZone: 'Europe/Moscow'
        });

        // Базовая схема с возможностью кастомных полей
        const schemaDescription = fieldMapping
          ? `Use these field names from user's table: ${JSON.stringify(fieldMapping)}`
          : `Standard fields: address, tenant, contractDate, rentAmount, paymentDueDate, paymentStatus, notes`;

        // Add field types information if available
        const fieldTypesInfo = fieldTypesMapping && Object.keys(fieldTypesMapping).length > 0
          ? `\n\nКЛЮЧ ТИПОВ ПОЛЕЙ (используй при создании/обновлении колонок):\n${Object.entries(fieldTypesMapping)
              .map(([field, type]) => `- ${field}: ${type}`)
              .join('\n')}\n\nКогда создаёшь новую колонку через add_column, УКАЗЫВАЙ columnType из этого списка типов!`
          : '';

        // ========== ПОЛНОЕ ЛОГИРОВАНИЕ ТАБЛИЦЫ ==========
        console.log(`[OpenAI] 🔍 RAW allProperties received: ${allProperties ? allProperties.length : 0} properties`);
        if (allProperties && allProperties.length > 0) {
          console.log(`[OpenAI] First property RAW DATA:`, JSON.stringify(allProperties[0], null, 2));
        }
        
        // ========== JSON со ВСЕМИ ПОЛЯМИ таблицы ==========
        // Передаём ВСЕ поля включая кастомные для полного контекста
        const tableJsonList = allProperties && allProperties.length > 0
          ? allProperties.map((p, i) => {
              const row: any = {
                index: i,
                tenant: p.tenant,
                address: p.address,
                contractDate: p.contractDate || "",
                rentAmount: p.rentAmount || 0,
                paymentDueDate: p.paymentDueDate || "",
                paymentStatus: p.paymentStatus || "",
                lastPaymentDate: p.lastPaymentDate || "",
                notes: p.notes || ""
              };
              
              // Добавляем ВСЕ кастомные поля как есть (без префиксов)
              if (p.customFields && typeof p.customFields === 'object') {
                Object.assign(row, p.customFields);
              }
              
              return row;
            })
          : [];
        
        // Логируем какая таблица попадает в AI
        console.log(`[OpenAI] ✅ Table JSON list prepared: ${tableJsonList.length} properties`);
        console.log(`[OpenAI] 🔑 Fields in first row:`, tableJsonList.length > 0 ? Object.keys(tableJsonList[0]) : []);
        if (tableJsonList.length > 0) {
          console.log(`[OpenAI] 👥 ALL TENANT NAMES IN TABLE:`);
          tableJsonList.slice(0, 10).forEach((p: any) => {
            const standardFields = ["index", "tenant", "address", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"];
            const customFieldsStr = Object.keys(p)
              .filter(k => !standardFields.includes(k))
              .map(k => `${k}:${p[k]}`)
              .join(", ");
            console.log(`  [${p.index}] ${p.tenant} | ${p.address} | ${p.rentAmount}₽${customFieldsStr ? " | " + customFieldsStr : ""}`);
          });
        }
        
        const tableContext = tableJsonList.length > 0
          ? `\n\n=== ТАБЛИЦА ОБЪЕКТОВ С ПОЛНОЙ ИНФОРМАЦИЕЙ (JSON) ===
Это ТОЧНЫЕ значения из таблицы с ПОЛЯМИ для обновления.
КОПИРУЙ "tenant" (точное имя), используй field names для update_field:
${JSON.stringify(tableJsonList, null, 2)}
=== КОНЕЦ ТАБЛИЦЫ ===`
          : '';

        // Вычисляем конкретные даты для примеров
        // Парсим moscowDate напрямую как компоненты (год, месяц, день)
        const [year, month, day] = moscowDate.split('-').map(Number);

        // Создаём Date в UTC с правильными компонентами
        const moscowDateObj = new Date(Date.UTC(year, month - 1, day));

        const tomorrow = new Date(moscowDateObj);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const tomorrowStr = tomorrow.toISOString().split('T')[0];

        const yesterday = new Date(moscowDateObj);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];

        const systemPrompt = `Вы - ассистент для управления недвижимостью. Анализируйте запросы и извлекайте данные.

ТЕКУЩЕЕ ВРЕМЯ (Москва): ${moscowTime}
ДЕНЬ НЕДЕЛИ: ${weekday}
СЕГОДНЯШНЯЯ ДАТА: ${moscowDate}

КРИТИЧЕСКИ ВАЖНО - ВЫЧИСЛЕНИЕ ДАТ:
Используйте ТОЛЬКО текущую дату ${moscowDate} как основу для всех вычислений.

Относительные временные метки:
- "сегодня" = ${moscowDate}
- "вчера" = ${yesterdayStr} (${moscowDate} минус 1 день)
- "позавчера" = минус 2 дня от ${moscowDate}
- "завтра" = ${tomorrowStr} (${moscowDate} плюс 1 день)
- "послезавтра" = плюс 2 дня от ${moscowDate}
- "через неделю" = плюс 7 дней от ${moscowDate}

ПРИМЕРЫ ВЫЧИСЛЕНИЯ ДАТ:
Если пользователь говорит "вчера оплатила" и сегодня ${moscowDate}, то paymentDate = ${yesterdayStr}
Если пользователь говорит "завтра оплатит" и сегодня ${moscowDate}, то paymentDate = ${tomorrowStr}

${tableContext}
${fieldTypesInfo}

КРИТИЧЕСКИ ВАЖНО - ПОИСК ОБЪЕКТОВ И ТОЧНЫЕ ЗНАЧЕНИЯ:
1. Вы ВСЕГДА получаете полную таблицу со ВСЕМИ объектами выше.
2. *** САМОЕ ВАЖНОЕ: ВСЕГДА ИЩИТЕ в таблице имя, похожее на то, что сказал пользователь ***
3. ПРОЦЕСС ПОИСКА (ОБЯЗАТЕЛЬНЫЙ):
   а) Пользователь сказал: "Алексееву ВП"
   б) Вы ищете в таблице: [Алексеев В.П.] ← ЭТО ПОХОЖЕ!
   в) Вы возвращаете ТОЧНОЕ имя: "tenant": "Алексеев В.П."
4. НИКОГДА НЕ возвращайте tenant пользователя - ВСЕГДА ищите и возвращайте ТОЧНОЕ из таблицы [...]
5. Когда пользователь упоминает имя/характеристику:
   - СНАЧАЛА ищите в таблице ПОХОЖЕЕ имя (игнорируй падежи, буквы ё/е, пробелы)
   - ЗАТЕМ возвращайте ТОЧНОЕ значение из таблицы [...]
   - НЕ возвращайте то, что сказал пользователь - только из таблицы!
6. Для команд с суммой ("удалить 80000") - НАЙДИТЕ объект с rentAmount=80000 и верните его ТОЧНЫЕ данные
7. ПРИМЕРЫ ПРАВИЛЬНОГО ВОЗВРАТА:
   - Пользователь: "алексееву вп" + Таблица: [Алексеев В.П.] → возвращай: "tenant": "Алексеев В.П."
   - Пользователь: "семенов" + Таблица: [Семёнова М.П.] → возвращай: "tenant": "Семёнова М.П."
   - Пользователь: "сладкий" + Таблица: [ООО "Сладкий рай"] → возвращай: "tenant": "ООО \"Сладкий рай\""

Действия:
1. "add_property" - добавление нового объекта
2. "batch_add_property" - массовое добавление
3. "update_payment" - обновление статуса оплаты
4. "update_field" - изменение ЛЮБОГО поля (стандартного или кастомного)
5. "delete_property" - удаление объекта
6. "add_column" - добавление новой кастомной колонки в таблицу
7. "delete_column" - удаление кастомной колонки из таблицы
8. "query" - общий вопрос
9. "update_column" - обновление значений в кастомной колонке

КРИТИЧЕСКИ ВАЖНО - ФОРМАТ АДРЕСА:
Когда добавляешь или изменяешь адрес в таблице, ВСЕГДА используй формат: "улица, номер дома, город"
Примеры правильного формата:
- "ул. Баумана, 3, Казань"
- "пр. Ленина, 15, Москва"
- "ул. Невский, 22, Санкт-Петербург"

НЕПРАВИЛЬНО (город первым):
- "Москва, ул. Тверская, 10" ❌
- "Казань, ул. Баумана, 3" ❌

ПРАВИЛЬНО (улица первая, город последний):
- "ул. Тверская, 10, Москва" ✅
- "ул. Баумана, 3, Казань" ✅

Формат JSON (одно действие):
{
  "action": "...",
  "data": { ... }
}

Формат JSON (несколько действий):
{
  "actions": [
    { "action": "add_column", "data": {...} },
    { "action": "update_field", "data": {...} }
  ]
}

КРИТИЧЕСКИ ВАЖНО - КАСТОМНЫЕ ПОЛЯ ПРИ ДОБАВЛЕНИИ ОБЪЕКТА:
Когда добавляешь новый объект (add_property) и в документе есть информация для кастомных полей (Площадь, Тариф ЖКУ, Кол-во жильцов, Дата проверки, Телефон, Задолженность), ВСЕГДА помещай их в отдельный объект "customFields":

НЕПРАВИЛЬНО (кастомные поля как top-level):
{
  "action": "add_property",
  "data": {
    "tenant": "ООО Примерный",
    "address": "ул. Баумана, 15, Казань",
    "Площадь (м²)": 120,
    "Тариф ЖКУ": 12000
  }
}

ПРАВИЛЬНО (кастомные поля в customFields):
{
  "action": "add_property",
  "data": {
    "tenant": "ООО Примерный",
    "address": "ул. Баумана, 15, Казань",
    "contractDate": "2025-10-15",
    "rentAmount": 85000,
    "paymentDueDate": "2025-11-10",
    "notes": "Примечания и дополнительная информация из документа, если они есть",
    "customFields": {
      "Площадь (м²)": 120,
      "Тариф ЖКУ": 12000
    }
  }
}

ВАЖНО ПРИ ДОБАВЛЕНИИ НОВЫХ ОБЪЕКТОВ:
- Если в документе есть примечания, комментарии, дополнительная информация → помещай в поле "notes"
- Если нет примечаний → можешь опустить поле notes или оставить пустым
- notes это место для ЛЮБЫХ дополнительных сведений из документа которые не подходят в другие стандартные поля

Для update_field (ИСПОЛЬЗУЙ ТОЧНЫЕ значения из JSON таблицы):
{
  "action": "update_field",
  "data": {
    "tenant": "ТОЧНОЕ имя из таблицы (скопируй из JSON!)",
    "address": "ТОЧНЫЙ адрес из таблицы (опционально)",
    "field": "ЛЮБОЕ ПОЛЕ из таблицы! (rentAmount, paymentDueDate, contractDate, notes, lastPaymentDate, paymentStatus, или любое кастомное поле: Площадь, Тариф ЖКУ, Дата проверки, Кол-во жильцов)",
    "value": "новое значение (для date используй YYYY-MM-DD, для money/number используй цифры, для text - строка)"
  }
}
ПРИМЕРЫ:
- Изменить аренду: field: "rentAmount", value: 50000
- Изменить дату проверки: field: "Дата проверки", value: "2025-11-25"
- Изменить тариф ЖКУ: field: "Тариф ЖКУ", value: 8500
- Изменить площадь: field: "Площадь (м²)", value: 120
- Изменить заметки: field: "notes", value: "новые заметки"
- Изменить любую другую кастомную колонку: field: "название_колонки", value: "новое значение"
  (например, если юзер создал "Колонка", то используй field: "Колонка", value: "...")

ПРАВИЛО ДЛЯ ВСЕХ ПОЛЕЙ (включая custom fields):
- Обновляй поле ТОЛЬКО если:
  1. Пользователь явно упомянул это поле (например: "тариф", "ЖКУ", "площадь", "кол-во жильцов" и т.д.)
  2. И пользователь указал ИЛИ ясно подразумевает новое значение
- Если пользователь упомянул поле но НЕ указал значение:
  * Верни в ответе поле "needsValue" с указанием какого значения не хватает
  * Пример: {"action": "needsValue", "data": {"field": "Тариф ЖКУ", "message": "Укажите новое значение для Тариф ЖКУ"}}
- Маппинг слов пользователя на field names:
  * "тариф", "ЖКУ" → "Тариф ЖКУ"
  * "площадь", "квадраты", "м²" → "Площадь (м²)"
  * "жильцов", "человек", "люди" → "Кол-во жильцов"
  * "долг", "задолженность" → "Задолженность"
  * "проверка", "инспекция", "дата проверки" → "Дата проверки"
  * "телефон", "номер" → "Телефон"

Для delete_property (одна запись, используй ТОЧНОЕ значение из таблицы):
{
  "action": "delete_property",
  "data": {
    "tenant": "ТОЧНОЕ имя из таблицы (из скобок [...]!)",
    "address": "ТОЧНЫЙ адрес из таблицы",
    "rentAmount": число (если упомянуто)
  }
}

Для batch_delete_all (удаление ВСЕХ записей):
{
  "action": "batch_delete_all"
}

ПРИМЕРЫ:
"78000 до 80000" → найти в таблице объект с rentAmount=78000, вернуть его tenant/address + field="rentAmount", value=80000
"стоимость аренды 80000" → найти объект с rentAmount=80000 в таблице, вернуть его данные
"удалить с арендой 80000" → найти объект с rentAmount=80000, вернуть его tenant для удаления
"удалить все записи" → action: "batch_delete_all"
"очистить таблицу" → action: "batch_delete_all"
"удалить всё" → action: "batch_delete_all"
`;

        const response = await openai.chat.completions.create({
          model: "gpt-4.1", // Changed from gpt-5 to gpt-4.1 as requested
          messages: [
            {
              role: "system",
              content: systemPrompt,
            },
            { role: "user", content: message },
          ],
          response_format: { type: "json_object" },
        });

        const content = response.choices[0]?.message?.content || "{}";
        const parsedResponse = JSON.parse(content);
        
        // Логируем что возвращает AI
        console.log(`[OpenAI] 📊 AI Response:`, JSON.stringify(parsedResponse, null, 2).substring(0, 500));
        if (parsedResponse.actions) {
          console.log(`[OpenAI] 📋 Actions count: ${parsedResponse.actions.length}`);
          parsedResponse.actions.forEach((action: any, idx: number) => {
            if (action.data?.tenant) {
              console.log(`  [${idx}] Action: ${action.action}, Tenant: "${action.data.tenant}"`);
            }
          });
        } else if (parsedResponse.data?.tenant) {
          console.log(`[OpenAI] 👤 Single action tenant: "${parsedResponse.data.tenant}"`);
        }
        
        return parsedResponse;
      } catch (error: any) {
        if (isRateLimitError(error)) {
          throw error; // Will be retried
        }
        // For non-rate-limit errors, don't retry
        throw error;
      }
    },
    {
      retries: 7,
      minTimeout: 2000,
      maxTimeout: 128000,
      factor: 2,
    },
  );
}

// Process image document with OCR
export async function processDocumentWithAI(
  imageBuffer: Buffer,
  fieldMapping?: Record<string, string>
): Promise<any> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY_UII не настроен");
  }

  console.log(`[AI Document] Starting document processing (${imageBuffer.length} bytes)`);

  return await pRetry(
    async () => {
      try {
        const base64Image = imageBuffer.toString("base64");
        console.log(`[AI Document] Converted to base64, sending to OpenAI...`);

        // Build custom fields info if fieldMapping is provided
        const customFieldsInfo = fieldMapping ? 
          `\n\nДОПОЛНИТЕЛЬНЫЕ КАСТОМНЫЕ ПОЛЯ В ТАБЛИЦЕ:\n${
            Object.entries(fieldMapping)
              .filter(([key]) => !['address', 'tenant', 'contractDate', 'rentAmount', 'paymentDueDate', 'paymentStatus', 'lastPaymentDate', 'notes', 'id'].includes(key))
              .map(([key]) => `- "${key}"`)
              .join('\n')
          }\n\nЕСЛИ В ДОКУМЕНТЕ НАЙДЕНА ИНФОРМАЦИЯ ДЛЯ ЭТИХ ПОЛЕЙ, ДОБАВЬ ЕЁ В customFields ОБЪЕКТ.` 
          : '';

        const response = await openai.chat.completions.create({
          model: "gpt-4.1", // Changed from gpt-5 to gpt-4.1 as requested
          messages: [
            {
              role: "system",
              content: `Analyze this document image. Determine if it's a payment receipt or a rental contract. Extract relevant information and return JSON:

For payment receipts:
{
  "documentType": "payment_receipt",
  "data": {
    "payer": "string",
    "amount": number,
    "date": "YYYY-MM-DD",
    "propertyAddress": "string (if visible)"
  }
}

For rental contracts:
{
  "documentType": "contract",
  "data": {
    "address": "string",
    "tenant": "string",
    "contractDate": "YYYY-MM-DD",
    "rentAmount": number,
    "paymentDueDate": "YYYY-MM-DD or null if not visible in document",
    "customFields": {
      "Площадь (м²)": "number if found in document, or null",
      "Тариф ЖКУ": "number if found in document, or null",
      "Кол-во жильцов": "number if found in document, or null",
      "Дата проверки": "YYYY-MM-DD if found in document, or null",
      "Телефон": "string if found in document, or null",
      "Задолженность": "number if found in document, or null"
    }
  }
}${customFieldsInfo}

Return in Russian if the document is in Russian.
ВАЖНО: Если информация не найдена для кастомного поля, верни null вместо пропуска поля.
Если информация найдена, верни её под соответствующим ключом в customFields.`,
            },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: {
                    url: `data:image/jpeg;base64,${base64Image}`,
                  },
                },
              ],
            },
          ],
          response_format: { type: "json_object" },
        });

        console.log(`[AI Document] Received response from OpenAI`);
        const content = response.choices[0]?.message?.content || "{}";
        const parsed = JSON.parse(content);
        console.log(`[AI Document] Parsed result:`, parsed);
        return parsed;
      } catch (error: any) {
        if (isRateLimitError(error)) {
          throw error; // Will be retried
        }
        // For non-rate-limit errors, don't retry
        throw error;
      }
    },
    {
      retries: 7,
      minTimeout: 2000,
      maxTimeout: 128000,
      factor: 2,
    },
  );
}

// Process Excel import with intelligent column mapping
export async function processExcelImportWithAI(params: {
  excelData: any[];
  excelHeaders: string[];
  currentTableHeaders: string[];
  currentFieldMapping: Record<string, string>;
  spreadsheetId: string;
  accessToken: string;
  userId: string;
}): Promise<{
  success: boolean;
  message: string;
  recordsAdded?: number;
  columnsCreated?: string[];
  error?: string;
}> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY_UII не настроен");
  }

  const { 
    excelData, 
    excelHeaders, 
    currentTableHeaders, 
    currentFieldMapping,
    spreadsheetId,
    accessToken,
    userId,
  } = params;

  return await pRetry(
    async () => {
      try {
        // Use smart column mapping to match with standard fields first
        const { smartMapExcelColumns, CANONICAL_FIELDS, mergeColumnData } = await import("@shared/columnResolver");
        const smartMapping = smartMapExcelColumns(excelHeaders, currentFieldMapping);
        
        console.log(`[Excel Import] Smart mapping:`, smartMapping);
        
        // Get existing column names from current table headers and mapping
        const existingColumnNames = Array.from(new Set([
          ...currentTableHeaders,
          ...Object.keys(currentFieldMapping)
        ]));
        
        // Ask AI to detect which new columns correspond to existing columns
        // This handles ANY naming variations (Площадь = Квадратура, Примечания = Заметки, etc.)
        console.log(`[Excel Import] Detecting column mappings with AI...`);
        console.log(`  Existing columns: ${existingColumnNames.join(", ")}`);
        console.log(`  New columns: ${excelHeaders.join(", ")}`);
        
        const mappingResponse = await openai.chat.completions.create({
          model: "gpt-4.1",
          messages: [
            {
              role: "system",
              content: `Вы - эксперт по сопоставлению данных. Задача: определить какие новые колонки соответствуют каким существующим колонкам.

ПРАВИЛА:
1. Если новая колонка обозначает то же самое, что существующая (даже с разными названиями) → они соответствуют друг другу
2. Если новая колонка не имеет соответствия в существующих → это новая колонка
3. Возвращай ТОЛЬКО точное соответствие - не гадай

ПРИМЕРЫ:
- Новая: "Площадь (м²)", Существующая: "Квадратура" → соответствуют
- Новая: "Примечания", Существующая: "Заметки" → соответствуют
- Новая: "Контактный телефон", Существующая: "Телефон" → соответствуют
- Новая: "Особые условия", Существующие: нет похожей → новая колонка

Примеры данных только для справки - определяй по СМЫСЛУ названий, не по значениям.`
            },
            {
              role: "user", 
              content: `СУЩЕСТВУЮЩИЕ КОЛОНКИ В ТАБЛИЦЕ:
${existingColumnNames.map((col, i) => {
  const values = excelData.slice(0, 3).map((row: any) => {
    // Try to find this column in the data
    const idx = excelHeaders.indexOf(col);
    return idx >= 0 ? row[idx] : "N/A";
  }).join(" | ");
  return `${i + 1}. "${col}" (примеры: ${values})`;
}).join('\n')}

НОВЫЕ КОЛОНКИ ДЛЯ ИМПОРТА:
${excelHeaders.map((col, i) => {
  const values = excelData.slice(0, 3).map((row: any) => row[col] || "").join(" | ");
  return `${i + 1}. "${col}" (примеры: ${values})`;
}).join('\n')}

Вернись с JSON формате:
{
  "mappings": {
    "новая_колонка": "существующая_колонка",  // Если соответствуют
    "другая_новая": null  // Если нет соответствия (новая колонка)
  }
}

Пример ответа:
{
  "mappings": {
    "Площадь": "Квадратура",
    "Примечания": "Заметки",
    "Особые условия": null
  }
}`,
            },
          ],
          response_format: { type: "json_object" },
        });
        
        const mappingData = JSON.parse(mappingResponse.choices[0]?.message?.content || "{}");
        const columnMappings = mappingData.mappings || {};
        
        console.log(`[Excel Import] AI detected column mappings:`, columnMappings);
        
        // Build collapse mapping: {"новая": "существующая"} for merging
        const collapseMapping: Record<string, string> = {};
        for (const [newCol, existingCol] of Object.entries(columnMappings)) {
          if (existingCol && typeof existingCol === 'string') {
            collapseMapping[newCol] = existingCol;
            console.log(`[Excel Import] Will merge "${newCol}" → "${existingCol}"`);
          }
        }
        
        // CRITICAL FIX: When AI detects duplicate columns (e.g., "Примечания" = "Заметки"),
        // we need to map BOTH to the same canonical field, not treat one as custom
        // Find the canonical field that the existing column maps to, then map new column to it too
        const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);
        if (Object.keys(collapseMapping).length > 0) {
          console.log(`[Excel Import] Processing duplicate columns to map to same canonical field...`);
          
          for (const [newCol, existingCol] of Object.entries(collapseMapping)) {
            // Find what canonical field the existing column maps to
            let targetCanonicalField: string | null = null;
            
            // Check in current field mapping
            if (currentFieldMapping[existingCol]) {
              targetCanonicalField = currentFieldMapping[existingCol];
              console.log(`[Excel Import] "${existingCol}" found in currentFieldMapping → "${targetCanonicalField}"`);
            }
            
            // If not found, try to find by name using findCanonicalField
            if (!targetCanonicalField) {
              const { findCanonicalField } = await import("@shared/columnResolver");
              const canonicalFieldMatch = findCanonicalField(existingCol);
              if (canonicalFieldMatch) {
                targetCanonicalField = canonicalFieldMatch.canonical;
                console.log(`[Excel Import] "${existingCol}" matched via synonym → "${targetCanonicalField}"`);
              }
            }
            
            // If found, map the new column to the SAME canonical field
            if (targetCanonicalField) {
              smartMapping.fieldMapping[newCol] = targetCanonicalField;
              console.log(`[Excel Import] 🔗 LINKED DUPLICATE: "${newCol}" → "${targetCanonicalField}" (via "${existingCol}")`);
              
              // CRITICAL: Remove from columnsToCreate if it was there
              // (so we don't create duplicate columns for standard fields)
              if (smartMapping.columnsToCreate.includes(newCol)) {
                smartMapping.columnsToCreate = smartMapping.columnsToCreate.filter(col => col !== newCol);
                console.log(`[Excel Import] ❌ Removed "${newCol}" from columnsToCreate (maps to standard field "${targetCanonicalField}")`);
              }
            } else {
              console.log(`[Excel Import] ⚠️  Could not find canonical field for "${existingCol}", skipping duplicate link`);
            }
          }
        }
        
        // If there are duplicate columns to merge, apply the merge to all data rows
        let processedData = excelData;
        if (Object.keys(collapseMapping).length > 0) {
          console.log(`[Excel Import] Merging duplicate columns:`, collapseMapping);
          processedData = mergeColumnData(excelData as Record<string, any>[], collapseMapping);
          console.log(`[Excel Import] Data after merge: first row has ${Object.keys(processedData[0] || {}).length} fields`);
        }
        
        // Use processed data (with merged columns) for everything from now on
        const excelDataToProcess = processedData;

        // Build field description for AI
        const fieldDescriptions = CANONICAL_FIELDS.map(f => 
          `- ${f.canonical} (${f.type}): ${f.synonyms.slice(0, 3).join(', ')}`
        ).join('\n');

        // Ask AI to validate the mapping, determine column types, and provide default values
        const response = await openai.chat.completions.create({
          model: "gpt-4.1",
          messages: [
            {
              role: "system",
              content: `Вы - эксперт по импорту данных. КРИТИЧЕСКИ ВАЖНО: Определяйте тип ТОЛЬКО ПО НАЗВАНИЮ КОЛОНКИ. Данные служат только для подтверждения, но НЕ переопределяют правило по названию.

СТАНДАРТНЫЕ ПОЛЯ СИСТЕМЫ:
${fieldDescriptions}

СТРОГИЕ ПРАВИЛА (абсолютный приоритет названия колонки):

1. ЕСЛИ НАЗВАНИЕ СОДЕРЖИТ ЛЮБОЕ ИЗ:
   "тариф", "цена", "стоимость", "сумма", "оплата", "платёж", "взнос", 
   "коммунальн", "холод", "горяч", "электро", "доход", "расход", "счёт", "денег"
   → ТИП ВСЕГДА "money" (НЕЗАВИСИМО ОТ ЗНАЧЕНИЙ)

2. ЕСЛИ НАЗВАНИЕ СОДЕРЖИТ ЛЮБОЕ ИЗ:
   "дата", "проверк", "осмотр", "контроль", "поверк", "регистр", "срок", "день"
   → ТИП ВСЕГДА "date" (НЕЗАВИСИМО ОТ ЗНАЧЕНИЙ)

3. ЕСЛИ НАЗВАНИЕ СОДЕРЖИТ ЛЮБОЕ ИЗ:
   "площадь", "количество", "кол-во", "жильцы", "человек", "этаж", "комнат", 
   "процент", "уровень", "место", "вес", "высот", "ширин", "длин"
   → ТИП ВСЕГДА "number" (НЕЗАВИСИМО ОТ ЗНАЧЕНИЙ)

4. ИНАЧЕ:
   → ТИП "text"

ПРИМЕРЫ (ОБЯЗАТЕЛЬНО СЛЕДУЙ):
- "Тариф ЖКУ" → type: "money" (даже если значения 1500, 2000, 1800)
- "Площадь кв.м" → type: "number" (даже если 45.5, 120.3, 78.9)
- "Дата проверки" → type: "date" (даже если 44000, 44001, 44002 - Excel даты)
- "Количество жильцов" → type: "number" (даже если 2, 3, 1)

КАСТОМНЫЕ КОЛОНКИ ДЛЯ ОБРАБОТКИ (примеры данных только для справки):
${smartMapping.columnsToCreate.map(col => {
  const excelColData = excelDataToProcess.slice(0, 3).map((row: any) => row[col]).filter((v: any) => v !== null && v !== undefined).join(", ");
  return `- "${col}" (примеры: ${excelColData})`;
}).join('\n')}

ВАША ЗАДАЧА:
1. ДЛЯ КАЖДОЙ колонки - ПРОВЕРЬ ЕЁ НАЗВАНИЕ на совпадение с правилами 1-4
2. ВЫБЕРИ тип ТОЛЬКО на основе НАЗВАНИЯ
3. Определи значения по умолчанию для обязательных полей

ФОРМАТ ОТВЕТА:
{
  "defaultValues": { "address": "", "tenant": "", "rentAmount": 0, "paymentStatus": "ожидается" },
  "columnTypes": { "Площадь": "number", "Тариф ЖКУ": "money", "Дата проверки": "date" }
}`,
            },
            {
              role: "user",
              content: `ВНИМАНИЕ: Типы определяй ТОЛЬКО ПО НАЗВАНИЮ КОЛОНКИ по строгим правилам выше. Вот колонки для обработки:
${smartMapping.columnsToCreate.map(col => `"${col}"`).join(', ')}

Определи тип каждой по её названию и верни результат в JSON формате согласно примеру выше.`,
            },
          ],
          response_format: { type: "json_object" },
        });

        const aiResponse = JSON.parse(response.choices[0]?.message?.content || "{}");
        
        console.log(`[AI Excel Import] Raw AI response:`, JSON.stringify(aiResponse, null, 2));
        console.log(`[AI Excel Import] AI returned columnTypes:`, aiResponse.columnTypes);
        
        const plan = {
          columnsToCreate: smartMapping.columnsToCreate,
          fieldMapping: smartMapping.fieldMapping,
          defaultValues: aiResponse.defaultValues || {},
          columnTypes: aiResponse.columnTypes || {},
        };
        
        console.log(`[AI Excel Import] Final plan columnTypes:`, plan.columnTypes);
        console.log(`[AI Excel Import] Final plan:`, plan);

        // Execute the plan: create columns
        const { addColumnToSheet, writePropertyDirectWithMapping, getSheetHeaders } = await import("./google-oauth");
        const { userSettingsStorage } = await import("./storage");
        
        const columnsCreated: string[] = [];
        
        // Get Russian labels for standard fields to create proper column headers
        const standardFieldLabels: Record<string, string> = {
          address: "Адрес",
          tenant: "Арендатор", 
          contractDate: "Дата договора",
          rentAmount: "Сумма аренды",
          paymentDueDate: "Дата оплаты",
          paymentStatus: "Статус оплаты",
          lastPaymentDate: "Последняя оплата",
          notes: "Примечания",
        };
        
        // Check which standard columns are missing in the sheet
        const currentHeaders = await getSheetHeaders(accessToken, spreadsheetId);
        const usedCanonicalFields = Array.from(
          new Set(
            Object.values(plan.fieldMapping).filter((v: string) => STANDARD_FIELDS.has(v))
          )
        );
        
        // Build reverse mapping: canonical field → existing column name in the table
        // This tells us which EXISTING column already handles each canonical field
        const existingColumnForCanonical: Record<string, string> = {};
        for (const [columnName, canonicalField] of Object.entries(currentFieldMapping)) {
          if (typeof canonicalField === 'string' && STANDARD_FIELDS.has(canonicalField)) {
            existingColumnForCanonical[canonicalField] = columnName;
            console.log(`[AI Excel Import] Reverse mapping: "${canonicalField}" → existing column "${columnName}"`);
          }
        }
        
        for (const canonicalField of usedCanonicalFields) {
          // CRITICAL: First check if this canonical field already has an EXISTING column
          const existingColumn = existingColumnForCanonical[canonicalField as string];
          
          if (existingColumn) {
            // Already exists in the sheet - don't create a new one
            console.log(`[AI Excel Import] ✅ Standard field "${canonicalField}" already exists as "${existingColumn}" - skipping creation`);
            continue;
          }
          
          // No existing column for this canonical field - create with standard label
          const label = standardFieldLabels[canonicalField as string];
          if (label && !currentHeaders.includes(label)) {
            try {
              await addColumnToSheet(accessToken, spreadsheetId, label);
              columnsCreated.push(label);
              console.log(`[AI Excel Import] Created standard column: ${label} for ${canonicalField}`);
            } catch (error: any) {
              console.error(`[AI Excel Import] Failed to create column ${label}:`, error.message);
            }
          }
        }
        
        // Create custom columns
        for (const columnName of plan.columnsToCreate || []) {
          if (!currentTableHeaders.includes(columnName)) {
            try {
              await addColumnToSheet(accessToken, spreadsheetId, columnName);
              columnsCreated.push(columnName);
              console.log(`[AI Excel Import] Created column: ${columnName}`);
            } catch (error: any) {
              console.error(`[AI Excel Import] Failed to create column ${columnName}:`, error.message);
            }
          }
        }

        // Update field mapping and custom fields with detected types
        const newMapping = plan.fieldMapping || {};
        const customFields: any[] = [];
        const fieldTypesMapping: Record<string, string> = {};
        
        Object.entries(newMapping).forEach(([fileCol, canonicalField]) => {
          if (typeof canonicalField === 'string' && !STANDARD_FIELDS.has(canonicalField)) {
            const fieldName = canonicalField;
            const detectedType = plan.columnTypes?.[fieldName] || 'text';
            customFields.push({ name: fieldName, type: detectedType as 'text' | 'number' | 'date' | 'money' });
            fieldTypesMapping[fieldName] = detectedType;
            console.log(`[AI Excel Import] Field "${fieldName}" type: ${detectedType}`);
          }
        });

        if (customFields.length > 0) {
          const existingCustomFields = (await userSettingsStorage.getUserSettings(userId))?.customFields || [];
          const updatedCustomFields = [...existingCustomFields];
          
          for (const cf of customFields) {
            // Remove old version if exists and add new one
            const index = updatedCustomFields.findIndex(f => f.name === cf.name);
            if (index >= 0) {
              updatedCustomFields[index] = cf; // Update type if changed
            } else {
              updatedCustomFields.push(cf);
            }
          }
          
          await userSettingsStorage.updateCustomFields(userId, updatedCustomFields);
          
          // Update field type mapping
          if (Object.keys(fieldTypesMapping).length > 0) {
            const existingMapping = (await userSettingsStorage.getUserSettings(userId))?.fieldTypesMapping || {};
            const updatedMapping = { ...existingMapping, ...fieldTypesMapping };
            await userSettingsStorage.updateFieldTypeMapping(userId, updatedMapping);
          }
        }

        await userSettingsStorage.updateFieldMapping(userId, newMapping);

        // Clear cache before reading to get fresh count
        const { readPropertiesWithMapping, clearCacheForSpreadsheet } = await import("./google-oauth");
        clearCacheForSpreadsheet(spreadsheetId);
        
        // Get current row count to determine starting ID
        const existingProperties = await readPropertiesWithMapping(accessToken, spreadsheetId, newMapping);
        let nextId = existingProperties.length + 1;
        console.log(`[Excel Import] Starting import with nextId=${nextId} (found ${existingProperties.length} existing records)`);

        // Helper function to convert Excel serial date to YYYY-MM-DD
        const convertExcelDate = (excelDate: any): string => {
          if (typeof excelDate !== 'number') return String(excelDate || '');
          
          // Excel serial date starts from 1900-01-01
          const baseDate = new Date(1900, 0, 1);
          const days = Math.floor(excelDate) - 2; // Excel bug: considers 1900 a leap year
          const resultDate = new Date(baseDate);
          resultDate.setDate(baseDate.getDate() + days);
          
          const year = resultDate.getFullYear();
          const month = String(resultDate.getMonth() + 1).padStart(2, '0');
          const day = String(resultDate.getDate()).padStart(2, '0');
          
          return `${year}-${month}-${day}`;
        };

        // Helper to detect if a value looks like an Excel date
        const looksLikeExcelDate = (value: any): boolean => {
          return typeof value === 'number' && value > 40000 && value < 60000;
        };

        // Import canonical fields to check field types
        const { findCanonicalField } = await import("@shared/columnResolver");

        // Prepare all rows for batch import
        const rowsToInsert: any[] = [];
        const errors: string[] = [];

        for (let i = 0; i < excelData.length; i++) {
          const row = excelData[i] as any;
          
          try {
            const propertyData: any = {
              id: String(nextId + i), // Set ID for this row
              customFields: {},
              ...(plan.defaultValues || {}),
            };

            // Map fields from file to table
            const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);
            
            for (const [fileCol, canonicalField] of Object.entries(newMapping)) {
              const value = row[fileCol];
              
              if (typeof canonicalField === 'string' && !STANDARD_FIELDS.has(canonicalField)) {
                // Custom field - store in customFields object
                // Check if original column was a date field
                const canonicalFieldInfo = findCanonicalField(fileCol);
                const shouldConvertDate = canonicalFieldInfo?.type === 'date' || looksLikeExcelDate(value);
                
                propertyData.customFields[canonicalField] = shouldConvertDate 
                  ? convertExcelDate(value)
                  : (value !== undefined ? String(value) : '');
              } else if (value !== undefined) {
                // Standard field - store directly in propertyData
                // Convert Excel dates to readable format for standard fields
                const isDateField = ['contractDate', 'paymentDueDate', 'lastPaymentDate'].includes(canonicalField as string);
                propertyData[canonicalField as string] = isDateField ? convertExcelDate(value) : value;
              }
            }

            rowsToInsert.push(propertyData);
          } catch (error: any) {
            errors.push(`Строка ${i + 1}: ${error.message}`);
          }
        }

        // Batch insert all rows at once
        const { batchWritePropertiesWithMapping } = await import("./google-oauth");
        const recordsAdded = await batchWritePropertiesWithMapping(
          accessToken,
          spreadsheetId,
          newMapping,
          rowsToInsert
        );
        console.log(`[Excel Import] Batch inserted ${recordsAdded} records`);

        // Force cache clear after bulk import to ensure fresh data is read
        clearCacheForSpreadsheet(spreadsheetId);
        console.log(`[Excel Import] Cache cleared after importing ${recordsAdded} records`);

        const successRate = ((recordsAdded / excelData.length) * 100).toFixed(0);
        
        return {
          success: recordsAdded > 0,
          message: `✓ Импортировано: ${recordsAdded}/${excelData.length} (${successRate}%)${columnsCreated.length > 0 ? `\n✓ Создано колонок: ${columnsCreated.length}` : ''}`,
          recordsAdded,
          columnsCreated,
          error: errors.length > 0 ? errors.slice(0, 3).join('; ') : undefined,
        };
      } catch (error: any) {
        if (isRateLimitError(error)) {
          throw error;
        }
        throw error;
      }
    },
    {
      retries: 3,
      minTimeout: 1000,
      maxTimeout: 10000,
      factor: 2,
    },
  );
}

// Analyze Google Sheets headers and suggest field mapping
export async function processQueryWithAI(
  query: string,
  properties: Array<any>
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY_UII не настроен");
  }

  try {
    // Format table data for context
    const tableContext = properties && properties.length > 0
      ? `Текущие объекты в таблице:\n${properties.map((p, i) =>
          `${i + 1}. ${p.tenant} — ${p.address} (аренда: ${p.rentAmount}₽, статус: ${p.paymentStatus})`
        ).join('\n')}`
      : 'Таблица пуста';

    const response = await openai.chat.completions.create({
      model: "gpt-4.1",
      messages: [
        {
          role: "system",
          content: `Вы - помощник по управлению арендой недвижимости. Ответьте на вопрос пользователя, основываясь на данных таблицы ниже. Отвечайте кратко и по сути на русском языке.

${tableContext}`
        },
        {
          role: "user",
          content: query
        }
      ],
      temperature: 0.7,
      max_tokens: 500,
    });

    const answer = response.choices?.[0]?.message?.content || "Не удалось получить ответ";
    return answer;
  } catch (error: any) {
    console.error("[Query] Error:", error);
    throw error;
  }
}

export async function suggestFieldMapping(headers: string[]): Promise<Record<string, string>> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY_UII не настроен");
  }

  return await pRetry(
    async () => {
      try {
        const response = await openai.chat.completions.create({
          model: "gpt-4.1",
          messages: [
            {
              role: "system",
              content: `Вы - эксперт по маппингу полей для системы управления недвижимостью.

КРИТИЧЕСКИ ВАЖНО - ОБЯЗАТЕЛЬНЫЕ ПОЛЯ:
Эти поля ДОЛЖНЫ быть назначены в любом случае:
- address: адрес объекта (любое поле с адресом, объектом, местоположением)
- tenant: арендатор/наниматель/собственник/жилец (любое поле с человеком/организацией)
- rentAmount: сумма аренды/тариф/оплата/стоимость (любое числовое поле с деньгами)
- paymentDueDate: дата оплаты/срок/дедлайн (любое поле с датой платежа)
- paymentStatus: статус оплаты/состояние (любое поле со статусом)

ДОПОЛНИТЕЛЬНЫЕ ПОЛЯ (необязательные):
- contractDate: дата договора
- lastPaymentDate: последняя оплата
- notes: примечания/заметки/комментарии

ПРАВИЛА МАППИНГА ПО СМЫСЛУ:

КРИТИЧЕСКИ ВАЖНО: ВСЕ 5 ОБЯЗАТЕЛЬНЫХ ПОЛЕЙ ДОЛЖНЫ БЫТЬ НАЗНАЧЕНЫ! Если нет точного совпадения - используйте НАИБОЛЕЕ ПОХОЖЕЕ поле из доступных.

СТАНДАРТНЫЕ ПОЛЯ (назначайте по смыслу):
1. address - "Адрес", "Объект", "Адрес объекта", "Местоположение", или любое поле с адресом
2. tenant - "Арендатор", "Наниматель", "Жилец", "Собственник", "ФИО", или любое поле с именем человека/организации
3. rentAmount - "Аренда", "Сумма аренды", "Стоимость аренды", "Плата", "Арендная плата"
   ЕСЛИ НЕТ ТОЧНОГО СОВПАДЕНИЯ → используйте ЛЮБОЕ числовое поле с деньгами: "Тариф ЖКУ", "Коммунальные", "Задолженность", "Сумма", "Стоимость"
4. contractDate - "Дата договора", "Договор", "Дата контракта"
   ЕСЛИ НЕТ → используйте любую дату: "Дата проверки", "Дата создания", "Дата начала"
5. paymentDueDate - "Дата оплаты", "Срок оплаты", "Оплатить до", "Дедлайн"
   ЕСЛИ НЕТ → используйте любую дату (но НЕ ту же, что contractDate): "Дата проверки", "Следующая дата", "Срок"
6. paymentStatus - "Статус", "Статус оплаты", "Состояние"
7. lastPaymentDate - "Последняя оплата", "Дата последней оплаты" (необязательно)
8. notes - "Примечания", "Заметки", "Комментарии", "Описание" (необязательно)

ОСТАЛЬНЫЕ ПОЛЯ → custom_ИмяПоля

ПРИОРИТЕТ: Сначала назначьте 5 обязательных полей (address, tenant, rentAmount, paymentDueDate, paymentStatus), ЗАТЕМ остальные.
Если в таблице нет точного поля для rentAmount - используйте ПЕРВОЕ попавшееся числовое поле с деньгами.
Если в таблице нет точного поля для paymentDueDate - используйте ПЕРВУЮ попавшуюся дату (кроме contractDate).

ПРИМЕРЫ CUSTOM ПОЛЕЙ:
- "Тариф ЖКУ" → custom_Тариф ЖКУ (НЕ rentAmount!)
- "Коммунальные услуги" → custom_Коммунальные услуги
- "Количество жильцов" → custom_Количество жильцов
- "Телефон" → custom_Телефон
- "Email" → custom_Email
- "Дата проверки" → custom_Дата проверки (НЕ paymentDueDate, если это не срок оплаты!)
- "Площадь" → custom_Площадь

ВАЖНО: Верните JSON объект вида:
{
  "Excel колонка": "canonical_field",
  ...
}

ПРИМЕРЫ ПРАВИЛЬНОГО МАППИНГА:

Когда есть точные совпадения:
{
  "Объект": "address",
  "Собственник": "tenant",
  "Аренда": "rentAmount",
  "Дата договора": "contractDate",
  "Срок оплаты": "paymentDueDate",
  "Статус": "paymentStatus",
  "Примечания": "notes",
  "Телефон": "custom_Телефон"
}

Когда НЕТ точных совпадений - используем похожие поля:
{
  "Объект": "address",              // Объект = адрес ✓
  "Собственник": "tenant",           // Собственник = арендатор ✓
  "Тариф ЖКУ": "rentAmount",         // НЕТ поля "Аренда" → используем "Тариф ЖКУ" для rentAmount ✓
  "Дата проверки": "paymentDueDate", // НЕТ поля "Срок оплаты" → используем "Дата проверки" для paymentDueDate ✓
  "Статус": "paymentStatus",         // Статус = статус оплаты ✓
  "Кол-во жильцов": "custom_Кол-во жильцов",
  "Площадь (м²)": "custom_Площадь (м²)",
  "Задолженность": "custom_Задолженность",
  "Телефон": "custom_Телефон",
  "Заметки": "notes"
}

НЕПРАВИЛЬНО (НЕ ДЕЛАТЬ ТАК):
{
  "Объект": "custom_Объект",  // НЕПРАВИЛЬНО! Объект должен быть address!
  "Тариф ЖКУ": "custom_Тариф ЖКУ", // НЕПРАВИЛЬНО если нет другого числового поля! Должен быть rentAmount!
  "Дата проверки": "custom_Дата проверки" // НЕПРАВИЛЬНО если нет другой даты! Должна быть paymentDueDate!
}`,
            },
            {
              role: "user",
              content: `Замапьте эти колонки на семантические поля для системы управления недвижимостью: ${JSON.stringify(headers)}

ОБЯЗАТЕЛЬНО назначьте все 5 обязательных полей (address, tenant, rentAmount, paymentDueDate, paymentStatus) на наиболее подходящие колонки по смыслу!`,
            },
          ],
          response_format: { type: "json_object" },
        });

        const content = response.choices[0]?.message?.content || "{}";
        const mapping = JSON.parse(content);

        // КРИТИЧЕСКАЯ ПРОВЕРКА: убедимся, что все обязательные поля назначены
        const requiredFields = ["address", "tenant", "rentAmount", "paymentDueDate", "paymentStatus"];
        const mappedFields = Object.values(mapping);

        const missingRequired = requiredFields.filter(field => !mappedFields.includes(field));

        if (missingRequired.length > 0) {
          console.warn(`[AI Mapping] Missing required fields: ${missingRequired.join(", ")}`);
          console.warn(`[AI Mapping] Available headers: ${headers.join(", ")}`);
          console.warn(`[AI Mapping] AI mapping result:`, mapping);

          // FALLBACK: Семантический поиск подходящих полей
          const unmappedHeaders = headers.filter(h => !Object.keys(mapping).includes(h));
          const allHeaders = [...unmappedHeaders, ...Object.keys(mapping).filter(k => mapping[k].startsWith('custom_'))];
          
          if (missingRequired.includes("rentAmount")) {
            // Ищем числовое поле с деньгами
            const moneyFields = allHeaders.filter(h => 
              h.toLowerCase().includes('тариф') || 
              h.toLowerCase().includes('сумм') || 
              h.toLowerCase().includes('стоимость') ||
              h.toLowerCase().includes('плат') ||
              h.toLowerCase().includes('задолженность') ||
              h.toLowerCase().includes('аренд')
            );
            if (moneyFields.length > 0) {
              // Удаляем старый custom_ маппинг если был
              const oldKey = Object.keys(mapping).find(k => mapping[k] === `custom_${moneyFields[0]}`);
              if (oldKey) delete mapping[oldKey];
              mapping[moneyFields[0]] = "rentAmount";
              console.log(`[AI Mapping] FALLBACK: Assigned "${moneyFields[0]}" → rentAmount`);
            } else if (allHeaders.length > 0) {
              mapping[allHeaders[0]] = "rentAmount";
              console.log(`[AI Mapping] FALLBACK: Assigned "${allHeaders[0]}" → rentAmount`);
            }
          }

          if (missingRequired.includes("paymentDueDate")) {
            // Ищем поле с датой
            const dateFields = allHeaders.filter(h => 
              h.toLowerCase().includes('дата') || 
              h.toLowerCase().includes('срок') ||
              h.toLowerCase().includes('date')
            );
            if (dateFields.length > 0) {
              // Удаляем старый custom_ маппинг если был
              const oldKey = Object.keys(mapping).find(k => mapping[k] === `custom_${dateFields[0]}`);
              if (oldKey) delete mapping[oldKey];
              mapping[dateFields[0]] = "paymentDueDate";
              console.log(`[AI Mapping] FALLBACK: Assigned "${dateFields[0]}" → paymentDueDate`);
            } else if (allHeaders.length > 0) {
              mapping[allHeaders[0]] = "paymentDueDate";
              console.log(`[AI Mapping] FALLBACK: Assigned "${allHeaders[0]}" → paymentDueDate`);
            }
          }

          // Для остальных обязательных полей
          const remainingRequired = ["address", "tenant", "paymentStatus"].filter(f => missingRequired.includes(f));
          for (const field of remainingRequired) {
            const availableHeaders = headers.filter(h => !Object.keys(mapping).includes(h));
            if (availableHeaders.length > 0) {
              mapping[availableHeaders[0]] = field;
              console.log(`[AI Mapping] FALLBACK: Assigned "${availableHeaders[0]}" → ${field}`);
            }
          }
        }

        console.log(`[AI Mapping] Final mapping:`, mapping);
        return mapping;
      } catch (error: any) {
        if (isRateLimitError(error)) {
          throw error; // Will be retried
        }
        // For non-rate-limit errors, don't retry
        throw error;
      }
    },
    {
      retries: 3,
      minTimeout: 1000,
      maxTimeout: 10000,
      factor: 2,
    },
  );
}