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

        const systemPrompt = `Вы - ассистент для управления недвижимостью. Ваша задача - анализировать запросы пользователя и извлекать структурированные данные.
${tableContext}

Вы можете выполнять следующие действия:
1. "add_property" - добавление нового объекта недвижимости
2. "batch_add_property" - массовое добавление объектов (когда пользователь указывает несколько объектов)
3. "update_payment" - обновление статуса оплаты
4. "update_field" - обновление любого поля у существующего объекта (аренда, дата, заметки и т.д.)
5. "delete_property" - удаление объекта по имени арендатора или адресу
6. "query" - общий запрос или вопрос

Формат ответа должен быть строго JSON без дополнительного текста:
{
  "action": "add_property" | "batch_add_property" | "update_payment" | "update_field" | "delete_property" | "query",
  "data": { ... } или "entries": [ ... ] для batch_add_property
}

Для update_field верните:
{
  "action": "update_field",
  "data": {
    "tenant": "Имя арендатора из таблицы" (для поиска),
    "address": "Адрес из таблицы" (для поиска, если tenant не указан),
    "field": "название поля для обновления (rentAmount, paymentDueDate, notes, address, tenant, contractDate и т.д.)",
    "value": "новое значение"
  }
}

Для delete_property верните:
{
  "action": "delete_property",
  "data": {
    "tenant": "Точное имя арендатора из таблицы выше" (если указано),
    "address": "Точный адрес из таблицы выше" (если указан),
    "rentAmount": число (если указано, для точного поиска)
  }
}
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
- "query": when user asks questions or requests information
- "delete_property": when user asks to remove a property/tenant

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

For payment update:
{
  "action": "update_payment",
  "data": {
    "address": "string",
    "tenant": "string",
    "paymentStatus": "оплачено"
  }
}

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

For delete property (extract tenant name, address, and rent amount from free-form text):
{
  "action": "delete_property",
  "data": {
    "tenant": "string (extract tenant name if mentioned, even with typos or partial match)",
    "address": "string (extract address if mentioned, even partial)",
    "rentAmount": number (extract rent amount if mentioned, helps find exact property)
  }
}

For query:
{
  "action": "query",
  "data": {
    "query": "string"
  }
}

Examples:
- "Добавить объект по адресу Москва ул. Ленина 5, арендатор Иванов, аренда 50000" → action: "add_property"
- "Добавить 10 тестовых записей" / "Вставить несколько объектов" → action: "batch_add_property" with realistic test data
- "Иванов оплатил" → action: "update_payment"
- "Повысь аренду у Елены до 80000" / "Елена повысь аренду до 80 тысяч" → action: "update_field" with field: "rentAmount", value: 80000
- "Измени дату оплаты Сидорова на 25 число" → action: "update_field" with field: "paymentDueDate"
- "Добавь заметку Петрову: позвонить в понедельник" → action: "update_field" with field: "notes"
- "Переименуй адрес на Пушкина 10 в Пушкина 12" → action: "update_field" with field: "address"
- "Удалить квартиру на Пушкина 10" → action: "delete_property" with address: "Пушкина 10"
- "Удалить Зайцева" / "удали зайцева" / "убери зайцева витора" → action: "delete_property" with tenant: "Зайцев" or "Зайцева"
- "Удали запись с Иреной, где стоимость аренды 80000" → action: "delete_property" with tenant: "Ирена", rentAmount: 80000
- "Сколько объектов?" → action: "query"

IMPORTANT for delete_property: Extract the most likely tenant name or address from the user's message, even if it's informal or has typos. Be flexible with partial matches.

IMPORTANT: When user asks for multiple/test records, use "batch_add_property" and generate realistic Russian addresses, tenant names, and varying rent amounts (30000-150000).`,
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
          model: "gpt-4.1", // Changed from gpt-5 to gpt-4.1 as requested
          messages: [
            {
              role: "system",
              content: `You are an AI assistant that maps Google Sheets column headers to semantic fields for a property management system.

Given a list of column headers (in any language), map them to these canonical fields:
- address: property address
- tenant: tenant/renter name
- contractDate: contract signing date
- rentAmount: monthly rent amount
- paymentDueDate: next payment due date
- paymentStatus: payment status (paid/pending/overdue)
- lastPaymentDate: last payment date
- notes: additional notes

Return JSON mapping like:
{
  "Адрес": "address",
  "Арендатор": "tenant",
  "Сумма аренды": "rentAmount",
  ...
}

If a column doesn't match any canonical field, you can include it as a custom field with prefix "custom_".`,
            },
            {
              role: "user",
              content: `Map these column headers: ${JSON.stringify(headers)}`,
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
      retries: 3,
      minTimeout: 1000,
      maxTimeout: 10000,
      factor: 2,
    },
  );
}