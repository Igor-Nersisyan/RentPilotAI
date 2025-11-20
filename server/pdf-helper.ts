import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Load pdf-parse using CommonJS require - it exports a function directly
const pdfParse = require("pdf-parse");

export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    // pdf-parse is called directly as a function (CommonJS export)
    const data = await pdfParse(buffer);
    return data.text;
  } catch (error) {
    console.error("[PDF Helper] Error extracting text:", error);
    throw error;
  }
}
