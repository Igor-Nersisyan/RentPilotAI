import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Load pdf-parse v2.x using CommonJS require
const { PDFParse } = require("pdf-parse");

export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    // pdf-parse v2.x uses a class constructor
    const parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    await parser.destroy(); // cleanup
    return result.text;
  } catch (error) {
    console.error("[PDF Helper] Error extracting text:", error);
    throw error;
  }
}
