import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";
import * as pdfWorker from "pdfjs-dist/build/pdf.worker.mjs";

// Set up the worker
pdfjsLib.GlobalWorkerOptions.workerPort = new (pdfWorker as any).WorkerMessageHandler();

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
