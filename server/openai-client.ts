// OpenAI integration using direct API key
import OpenAI from "openai";
import pRetry from "p-retry";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

if (!OPENAI_API_KEY) {
  console.warn("⚠️  OPENAI_API_KEY не установлен. AI функции не будут работать.");
}

// the newest OpenAI model is "gpt-5" which was released August 7, 2025. do not change this unless explicitly requested by the user
const openai = new OpenAI({
  apiKey: OPENAI_API_KEY,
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
): Promise<any> {
  if (!OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY не настроен");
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

        // Добавляем контекст таблицы в промпт
        const tableContext = allProperties && allProperties.length > 0
          ? `\n\nТекущие объекты в таблице (для поиска):\n${allProperties.map((p, i) =>
              `${i + 1}. ${p.tenant} — ${p.address} (${p.rentAmount}₽)`
            ).join('\n')}`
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

КРИТИЧЕСКИ ВАЖНО - ПОИСК ОБЪЕКТОВ:
1. Вы ВСЕГДА получаете полную таблицу со ВСЕМИ объектами выше.
2. Когда пользователь упоминает характеристику БЕЗ имени (например: "аренда 80000", "78000 до 80000", "оплатила вчера"):
   - НАЙДИТЕ точное соответствие в таблице выше по rentAmount, tenant или другим полям
   - ИСПОЛЬЗУЙТЕ найденные tenant и address в ответе
   - НЕ оставляйте tenant/address пустыми, если данные есть в таблице
3. Для команд вида "Елена оплатила вчера" - НАЙДИТЕ "Елена" в таблице и верните ЕЁ tenant и address
4. Для команд с суммой ("удалить 80000") - НАЙДИТЕ объект с rentAmount=80000 и верните его данные

Действия:
1. "add_property" - добавление нового объекта
2. "batch_add_property" - массовое добавление
3. "update_payment" - обновление статуса оплаты
4. "update_field" - изменение поля (аренда, дата, заметки)
5. "delete_property" - удаление объекта
6. "add_column" - добавление новой колонки в таблицу
7. "delete_column" - удаление колонки из таблицы
8. "query" - общий вопрос
9. "update_column" - обновление значений в колонке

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

Для update_field:
{
  "action": "update_field",
  "data": {
    "tenant": "Имя из таблицы" (обязательно найдите в таблице!),
    "address": "Адрес из таблицы" (или используйте это),
    "field": "rentAmount|paymentDueDate|notes|...",
    "value": "новое значение"
  }
}

Для delete_property (одна запись):
{
  "action": "delete_property",
  "data": {
    "tenant": "Имя из таблицы" (найдите в таблице!),
    "address": "Адрес из таблицы",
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
              content: `You are an AI assistant for property management. Parse user messages in Russian or English and extract property information.

${schemaDescription}

Determine the user's intent and return JSON:

ACTIONS:
- "add_property": when user wants to add ONE new property
- "batch_add_property": when user wants to add MULTIPLE properties or test records
- "update_payment": when user mentions payment was made, or status update for existing property
- "update_field": when user wants to change ANY field value (rent, date, notes, address, tenant name, etc.)
- "add_column": Add a new column to the table
- "delete_column": Delete a column from the table
- "query": when user asks questions or requests information
- "delete_property": when user asks to remove a property/tenant
- "update_column": when user wants to update values in a column
- "batch_delete_all": when user asks to delete ALL records from the table

Return JSON with this structure:

For single property (action: "add_property"):
{
  "action": "add_property",
  "data": {
    "address": "string",
    "tenant": "string",
    "contractDate": "YYYY-MM-DD",
    "rentAmount": number,
    "paymentDueDate": "YYYY-MM-DD",
    "paymentStatus": "оплачено" | "просрочено" | "ожидается",
    "lastPaymentDate": "YYYY-MM-DD (optional, if payment was made)",
    "notes": "string (optional)"
  }
}

For multiple properties (action: "batch_add_property"):
{
  "action": "batch_add_property",
  "entries": [
    {
      "address": "string",
      "tenant": "string",
      "contractDate": "YYYY-MM-DD",
      "rentAmount": number,
      "paymentDueDate": "YYYY-MM-DD",
      "paymentStatus": "оплачено" | "просрочено" | "ожидается",
      "lastPaymentDate": "YYYY-MM-DD (optional, if payment was made)",
      "notes": "string (optional)"
    }
  ]
}

For payment update (extract tenant name and payment date, including relative dates like "вчера", "позавчера"):
{
  "action": "update_payment",
  "data": {
    "tenant": "string (extract from table context)",
    "address": "string (optional, alternative identifier)",
    "paymentStatus": "оплачено",
    "paymentDate": "YYYY-MM-DD (MUST calculate from relative date using ONLY moscowDate as base)"
  }
}

CRITICAL EXAMPLES for date calculation (CURRENT YEAR IS 2025!):
- If today is 2025-11-20 and user says "вчера оплатила" → paymentDate MUST be "2025-11-19"
- If today is 2025-11-20 and user says "сегодня оплатила" → paymentDate MUST be "2025-11-20"
- If today is 2025-11-20 and user says "позавчера оплатила" → paymentDate MUST be "2025-11-18"
- ALWAYS use current year from moscowDate! NEVER use wrong year like 2024 when it's actually 2025!

For field update (any field like rent amount, dates, notes, addresses, tenant names, etc.):
{
  "action": "update_field",
  "data": {
    "tenant": "string (to find the property)",
    "address": "string (alternative way to find)",
    "field": "rentAmount" | "paymentDueDate" | "contractDate" | "notes" | "address" | "tenant" | "lastPaymentDate",
    "value": "new value (number for rentAmount, YYYY-MM-DD for dates, string for others)"
  }
}

CRITICAL - ADDRESS FORMAT:
Always format addresses as: "street, number, city"
Examples:
- "ул. Баумана, 3, Казань"
- "пр. Ленина, 15, Москва"
- "ул. Невский, 22, Санкт-Петербург"

NEVER use format with city first like "Москва, ул. Тверская, 10" - this is WRONG!

For add column:
{
  "action": "add_column",
  "data": {
    "columnName": "string (название новой колонки)",
    "columnType": "text" | "number" | "date" (тип данных, по умолчанию text)
  }
}

For batch update field (update same field for all properties):
{
  "action": "batch_update_field",
  "data": {
    "field": "field name (can be custom field)",
    "value": "value to set for all properties"
  }
}

For delete column:
{
  "action": "delete_column",
  "data": {
    "columnName": "string (название колонки для удаления)"
  }
}

For delete property (extract tenant name, address, and rent amount from free-form text):
{
  "action": "delete_property",
  "data": {
    "tenant": "string (extract tenant name if mentioned, even with typos or partial match)",
    "address": "string (extract address if mentioned, even partial)",
    "rentAmount": number (extract rent amount if mentioned, helps find exact property)
  }
}

For batch delete all (delete ALL records):
{
  "action": "batch_delete_all"
}

For query:
{
  "action": "query",
  "data": {
    "query": "string"
  }
}

For update column:
{
  "action": "update_column",
  "data": {
    "columnName": "string (название колонки для обновления)",
    "values": ["value1", "value2", ...] (массив значений для обновления)
  }
}

Examples:
- "Добавить объект по адресу Москва, ул. Ленина, 5, арендатор Петров, аренда 50000" → action: "add_property"
- "Добавить 10 тестовых записей" → action: "batch_add_property"
- "Иванов оплатил" → action: "update_payment"
- "Повысь аренду у Елены до 80000" → action: "update_field", find Елена in table, field: "rentAmount", value: 80000
- "78000 до 80000" → action: "update_field", find rentAmount=78000 in table, return that tenant, field: "rentAmount", value: 80000
- "стоимость аренды 80000" → find object with rentAmount=80000, could be update_field or delete_property
- "Измени дату оплаты Сидорова на 25 число" → action: "update_field"
- "Добавь колонку Количество жильцов" → action: "add_column", columnName: "Количество жильцов", columnType: "number"
- "Добавь колонку Количество жильцов и заполни её значениями 2,3,1,4" →
{
  "actions": [
    { "action": "add_column", "data": { "columnName": "Количество жильцов", "columnType": "number" } },
    { "action": "update_column", "data": { "columnName": "Количество жильцов", "values": [2, 3, 1, 4] } }
  ]
}
- "Удали колонку Примечания" → action: "delete_column", columnName: "Примечания"
- "Удалить с арендой 80000" → action: "delete_property", find rentAmount=80000 in table, return tenant
- "Удалить Зайцева" → action: "delete_property" with tenant from table
- "Сколько объектов?" → action: "query"
- "удалить все записи" → action: "batch_delete_all"
- "очистить таблицу" → action: "batch_delete_all"
- "удалить всё" → action: "batch_delete_all"

CRITICAL: When user mentions rent amount (e.g., "80000", "78000 до 80000") without naming tenant/address:
1. Search the provided table context for matching rentAmount
2. Return the tenant/address from that row
3. Never leave tenant/address empty if table has matching data!`,
            },
            { role: "user", content: message },
          ],
          response_format: { type: "json_object" },
        });

        const content = response.choices[0]?.message?.content || "{}";
        return JSON.parse(content);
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
export async function processDocumentWithAI(imageBuffer: Buffer): Promise<any> {
  if (!OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY не настроен");
  }

  return await pRetry(
    async () => {
      try {
        const base64Image = imageBuffer.toString("base64");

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
    "paymentDueDate": "YYYY-MM-DD"
  }
}

Return in Russian if the document is in Russian.`,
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

        const content = response.choices[0]?.message?.content || "{}";
        return JSON.parse(content);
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

// Analyze Google Sheets headers and suggest field mapping
export async function suggestFieldMapping(headers: string[]): Promise<Record<string, string>> {
  if (!OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY не настроен");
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

КРИТИЧЕСКИ ВАЖНО: Будьте ОЧЕНЬ ТОЧНЫ при маппинге. Если поле не подходит ТОЧНО под определение стандартного поля - создавайте custom поле!

СТАНДАРТНЫЕ ПОЛЯ (используйте ТОЛЬКО если есть ТОЧНОЕ совпадение):
1. address - ТОЛЬКО: "Адрес", "Объект", "Адрес объекта", "Местоположение"
2. tenant - ТОЛЬКО: "Арендатор", "Наниматель", "Жилец", "Собственник", "ФИО"
3. rentAmount - ТОЛЬКО: "Аренда", "Сумма аренды", "Стоимость аренды", "Плата", "Арендная плата"
   НЕ ИСПОЛЬЗУЙТЕ rentAmount для: "Тариф ЖКУ", "Коммунальные", "Услуги", "ЖКХ"
4. contractDate - ТОЛЬКО: "Дата договора", "Договор", "Дата контракта"
5. paymentDueDate - ТОЛЬКО: "Дата оплаты", "Срок оплаты", "Оплатить до", "Дедлайн"
6. paymentStatus - ТОЛЬКО: "Статус", "Статус оплаты", "Состояние"
7. lastPaymentDate - ТОЛЬКО: "Последняя оплата", "Дата последней оплаты"
8. notes - ТОЛЬКО: "Примечания", "Заметки", "Комментарии", "Описание"

ВСЕ ОСТАЛЬНЫЕ ПОЛЯ → custom_ИмяПоля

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
{
  "Объект": "address",
  "Собственник": "tenant",
  "Аренда": "rentAmount",
  "Дата договора": "contractDate",
  "Срок оплаты": "paymentDueDate",
  "Статус": "paymentStatus",
  "Примечания": "notes",
  "Тариф ЖКУ": "custom_Тариф ЖКУ",
  "Кол-во жильцов": "custom_Кол-во жильцов",
  "Телефон": "custom_Телефон",
  "Дата проверки": "custom_Дата проверки"
}

НЕПРАВИЛЬНО (НЕ ДЕЛАТЬ ТАК):
{
  "Объект": "custom_Объект",  // НЕПРАВИЛЬНО! Объект = address
  "Собственник": "custom_Собственник",  // НЕПРАВИЛЬНО! Собственник = tenant
  "Тариф ЖКУ": "rentAmount"  // НЕПРАВИЛЬНО! Тариф ЖКУ ≠ Аренда, это custom поле!
  "Дата проверки": "paymentDueDate"  // НЕПРАВИЛЬНО! Дата проверки ≠ Срок оплаты!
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

          // FALLBACK: Попробуем назначить обязательные поля из доступных колонок
          const unmappedHeaders = headers.filter(h => !Object.keys(mapping).includes(h));
          
          if (missingRequired.includes("address") && unmappedHeaders.length > 0) {
            // Первая доступная колонка → address
            mapping[unmappedHeaders[0]] = "address";
            unmappedHeaders.shift();
            console.log(`[AI Mapping] FALLBACK: Assigned "${Object.keys(mapping).find(k => mapping[k] === "address")}" → address`);
          }

          if (missingRequired.includes("tenant") && unmappedHeaders.length > 0) {
            // Вторая доступная колонка → tenant
            mapping[unmappedHeaders[0]] = "tenant";
            unmappedHeaders.shift();
            console.log(`[AI Mapping] FALLBACK: Assigned "${Object.keys(mapping).find(k => mapping[k] === "tenant")}" → tenant`);
          }

          if (missingRequired.includes("rentAmount") && unmappedHeaders.length > 0) {
            // Третья доступная колонка → rentAmount
            mapping[unmappedHeaders[0]] = "rentAmount";
            unmappedHeaders.shift();
            console.log(`[AI Mapping] FALLBACK: Assigned "${Object.keys(mapping).find(k => mapping[k] === "rentAmount")}" → rentAmount`);
          }

          if (missingRequired.includes("paymentDueDate") && unmappedHeaders.length > 0) {
            // Четвёртая доступная колонка → paymentDueDate
            mapping[unmappedHeaders[0]] = "paymentDueDate";
            unmappedHeaders.shift();
            console.log(`[AI Mapping] FALLBACK: Assigned "${Object.keys(mapping).find(k => mapping[k] === "paymentDueDate")}" → paymentDueDate`);
          }

          if (missingRequired.includes("paymentStatus") && unmappedHeaders.length > 0) {
            // Пятая доступная колонка → paymentStatus
            mapping[unmappedHeaders[0]] = "paymentStatus";
            unmappedHeaders.shift();
            console.log(`[AI Mapping] FALLBACK: Assigned "${Object.keys(mapping).find(k => mapping[k] === "paymentStatus")}" → paymentStatus`);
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