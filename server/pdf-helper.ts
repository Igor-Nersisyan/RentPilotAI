import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Load pdf-parse using CommonJS require
const pdfParseModule = require("pdf-parse");

// The actual function is PDFParse (capital letters)
const PDFParse = pdfParseModule.PDFParse || pdfParseModule;

export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    const data = await PDFParse(buffer);
    return data.text;
  } catch (error) {
    console.error("[PDF Helper] Error extracting text:", error);
    throw error;
  }
}
