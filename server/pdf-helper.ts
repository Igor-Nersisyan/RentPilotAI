import { createRequire } from "node:module";
import * as pdfjsLib from "pdfjs-dist";

const require = createRequire(import.meta.url);

// Load pdf-parse v2.x using CommonJS require
const { PDFParse } = require("pdf-parse");

// Initialize PDF.js worker to fix API/Worker version mismatch
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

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
