import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.js";

// Set up the worker
const pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
pdfjsLib.GlobalWorkerOptions.workerPort = pdfjsWorker.default;

export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    // Load PDF from buffer
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    
    let fullText = "";
    
    // Extract text from all pages
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      
      // Combine text items
      const pageText = textContent.items
        .map((item: any) => item.str || "")
        .join(" ");
      
      fullText += pageText + "\n";
    }
    
    return fullText.trim();
  } catch (error) {
    console.error("[PDF Helper] Error extracting text:", error);
    throw error;
  }
}
