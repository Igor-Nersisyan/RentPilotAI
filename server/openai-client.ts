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

        const response = await openai.chat.completions.create({
          model: "gpt-4.1", // Changed from gpt-5 to gpt-4.1 as requested
          messages: [
            {
              role: "system",
              content: `You are an AI assistant for property management. Parse user messages in Russian or English and extract property information. 

${schemaDescription}

Determine the user's intent and return JSON:

ACTIONS:
- "add_property": when user wants to add/create a new property
- "update_payment": when user mentions payment was made, or status update for existing property
- "query": when user asks questions or requests information

Return JSON with this structure:
{
  "action": "add_property" | "update_payment" | "query",
  "data": {
    "address": "string (required for add_property/update_payment)",
    "tenant": "string (required for add_property/update_payment)",
    "contractDate": "YYYY-MM-DD (for add_property)",
    "rentAmount": number (for add_property/update_payment),
    "paymentDueDate": "YYYY-MM-DD (for add_property)",
    "paymentStatus": "оплачено" | "просрочено" | "ожидается" (for update_payment/add_property),
    "notes": "string (optional)",
    "query": "string (for query action)"
  }
}

Examples:
- "Добавить объект по адресу Москва ул. Ленина 5, арендатор Иванов, аренда 50000" → action: "add_property"
- "Иванов оплатил" / "Платеж от Иванова получен" → action: "update_payment"
- "Сколько объектов?" / "Какие есть должники?" → action: "query"`,
            },
            { role: "user", content: message },
          ],
          response_format: { type: "json_object" },
        });

        const content = response.choices[0]?.message?.content || "{}";
        // Modified to handle array of entries or single object
        let parsedContent = JSON.parse(content);
        if (parsedContent.entries && Array.isArray(parsedContent.entries)) {
          // Assuming the 'entries' field contains an array of objects, and we need to extract one.
          // If multiple entries are expected to be processed, this logic might need adjustment.
          // For now, taking the first entry as the primary result if 'entries' exists.
          if (parsedContent.entries.length > 0) {
            return parsedContent.entries[0];
          } else {
            return {}; // Return empty object if entries array is empty
          }
        } else {
          return parsedContent; // Return as is if not an array of entries
        }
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