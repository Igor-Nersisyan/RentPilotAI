import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Load pdf-parse using CommonJS require
const pdfParseModule = require("pdf-parse");

console.log("[PDF Helper] Module type:", typeof pdfParseModule);
console.log("[PDF Helper] Module keys:", Object.keys(pdfParseModule));
console.log("[PDF Helper] Has default:", "default" in pdfParseModule);
console.log("[PDF Helper] Module.default type:", typeof pdfParseModule.default);

// Try to find the actual parser function
const pdfParse = 
  typeof pdfParseModule === "function" ? pdfParseModule :
  typeof pdfParseModule.default === "function" ? pdfParseModule.default :
  pdfParseModule;

export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    console.log("[PDF Helper] Calling pdfParse with buffer size:", buffer.length);
    const data = await pdfParse(buffer);
    return data.text;
  } catch (error) {
    console.error("[PDF Helper] Error extracting text:", error);
    throw error;
  }
}
