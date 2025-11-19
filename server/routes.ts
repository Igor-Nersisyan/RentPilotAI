import type { Express } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
import { 
  readPropertiesFromSheet, 
  writePropertyToSheet, 
  updatePropertyInSheet,
  type SheetProperty 
} from "./google-sheets";
import { 
  processTextWithAI, 
  processDocumentWithAI
} from "./openai-client";
import { transcribeAudio } from "./assemblyai-client";
import { userSettingsStorage } from "./storage";
import { 
  type Property, 
  type DashboardStats, 
  type UpcomingEvent, 
  type Debtor,
  type AIProcessingResult,
  type DocumentProcessingResult,
  updateSpreadsheetRequestSchema,
  updateFieldMappingRequestSchema,
  updateOAuthTokensRequestSchema,
} from "@shared/schema";

const upload = multer({ storage: multer.memoryStorage() });

// Get spreadsheet ID from environment or default empty
const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID || '';

function convertSheetPropertyToProperty(sheetProp: SheetProperty): Property {
  const paymentDue = new Date(sheetProp.paymentDueDate);
  const today = new Date();
  const diffTime = today.getTime() - paymentDue.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  let paymentStatus: "paid" | "pending" | "overdue" = "pending";
  let daysOverdue = 0;
  
  if (sheetProp.paymentStatus === "оплачено" || sheetProp.paymentStatus === "paid") {
    paymentStatus = "paid";
  } else if (diffDays > 0) {
    paymentStatus = "overdue";
    daysOverdue = diffDays;
  }
  
  return {
    id: sheetProp.id,
    address: sheetProp.address,
    tenant: sheetProp.tenant,
    contractDate: sheetProp.contractDate,
    rentAmount: sheetProp.rentAmount,
    paymentDueDate: sheetProp.paymentDueDate,
    paymentStatus,
    daysOverdue: daysOverdue > 0 ? daysOverdue : undefined,
    lastPaymentDate: sheetProp.lastPaymentDate,
    notes: sheetProp.notes,
  };
}

export async function registerRoutes(app: Express): Promise<Server> {
  
  // Get all properties
  app.get("/api/properties", async (req, res) => {
    try {
      if (!SPREADSHEET_ID) {
        return res.status(400).json({ 
          error: "Google Sheets не настроен. Установите GOOGLE_SHEET_ID в переменных окружения." 
        });
      }
      
      const sheetProperties = await readPropertiesFromSheet(SPREADSHEET_ID);
      const properties = sheetProperties.map(convertSheetPropertyToProperty);
      res.json(properties);
    } catch (error: any) {
      console.error("Error reading properties:", error);
      res.status(500).json({ error: error.message || "Failed to read properties" });
    }
  });

  // Get dashboard statistics
  app.get("/api/dashboard-stats", async (req, res) => {
    try {
      if (!SPREADSHEET_ID) {
        return res.json({
          totalProperties: 0,
          totalRevenue: 0,
          occupancyRate: 0,
          pendingPayments: 0,
        });
      }
      
      const sheetProperties = await readPropertiesFromSheet(SPREADSHEET_ID);
      const properties = sheetProperties.map(convertSheetPropertyToProperty);
      
      const stats: DashboardStats = {
        totalProperties: properties.length,
        totalRevenue: properties.reduce((sum, p) => sum + p.rentAmount, 0),
        occupancyRate: properties.length > 0 ? 100 : 0,
        pendingPayments: properties.filter(p => p.paymentStatus !== "paid").length,
      };
      
      res.json(stats);
    } catch (error: any) {
      console.error("Error getting stats:", error);
      res.status(500).json({ error: error.message || "Failed to get statistics" });
    }
  });

  // Get upcoming events
  app.get("/api/upcoming-events", async (req, res) => {
    try {
      if (!SPREADSHEET_ID) {
        return res.json([]);
      }
      
      const sheetProperties = await readPropertiesFromSheet(SPREADSHEET_ID);
      const properties = sheetProperties.map(convertSheetPropertyToProperty);
      
      const events: UpcomingEvent[] = [];
      const today = new Date();
      const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
      
      properties.forEach((property, index) => {
        const paymentDue = new Date(property.paymentDueDate);
        
        // Add payment due events within next 30 days
        if (paymentDue >= today && paymentDue <= thirtyDaysFromNow && property.paymentStatus !== "paid") {
          events.push({
            id: `payment-${property.id}`,
            propertyAddress: property.address,
            eventType: "payment_due",
            date: property.paymentDueDate,
            description: `Платеж ${property.rentAmount.toLocaleString()} ₽ от ${property.tenant}`,
          });
        }
        
        // Add contract renewal events (6 months from contract date)
        const contractDate = new Date(property.contractDate);
        const renewalDate = new Date(contractDate);
        renewalDate.setMonth(renewalDate.getMonth() + 6);
        
        if (renewalDate >= today && renewalDate <= thirtyDaysFromNow) {
          events.push({
            id: `renewal-${property.id}`,
            propertyAddress: property.address,
            eventType: "contract_renewal",
            date: renewalDate.toISOString().split('T')[0],
            description: `Продление договора с ${property.tenant}`,
          });
        }
      });
      
      // Sort by date
      events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      
      res.json(events.slice(0, 10)); // Return top 10
    } catch (error: any) {
      console.error("Error getting events:", error);
      res.status(500).json({ error: error.message || "Failed to get events" });
    }
  });

  // Get debtors
  app.get("/api/debtors", async (req, res) => {
    try {
      if (!SPREADSHEET_ID) {
        return res.json([]);
      }
      
      const sheetProperties = await readPropertiesFromSheet(SPREADSHEET_ID);
      const properties = sheetProperties.map(convertSheetPropertyToProperty);
      
      const debtors: Debtor[] = properties
        .filter(p => p.paymentStatus === "overdue")
        .map(p => ({
          id: p.id,
          tenant: p.tenant,
          propertyAddress: p.address,
          amountOwed: p.rentAmount,
          daysOverdue: p.daysOverdue || 0,
        }))
        .sort((a, b) => b.daysOverdue - a.daysOverdue);
      
      res.json(debtors);
    } catch (error: any) {
      console.error("Error getting debtors:", error);
      res.status(500).json({ error: error.message || "Failed to get debtors" });
    }
  });

  // Process text input with AI
  app.post("/api/process-text", async (req, res) => {
    try {
      const { message } = req.body;
      
      if (!message) {
        return res.status(400).json({ 
          success: false, 
          error: "Message is required" 
        });
      }

      if (!SPREADSHEET_ID) {
        return res.status(400).json({ 
          success: false, 
          error: "Google Sheets не настроен. Установите GOOGLE_SHEET_ID в переменных окружения." 
        });
      }
      
      // Process with AI
      const aiResult = await processTextWithAI(message);
      
      // Handle different actions
      if (aiResult.action === "add_property" && aiResult.data) {
        await writePropertyToSheet({
          address: aiResult.data.address || "",
          tenant: aiResult.data.tenant || "",
          contractDate: aiResult.data.contractDate || new Date().toISOString().split('T')[0],
          rentAmount: aiResult.data.rentAmount || 0,
          paymentDueDate: aiResult.data.paymentDueDate || new Date().toISOString().split('T')[0],
          paymentStatus: aiResult.data.paymentStatus || "ожидается",
          notes: aiResult.data.notes,
        }, SPREADSHEET_ID);
        
        const result: AIProcessingResult = {
          success: true,
          message: `Добавлен новый объект: ${aiResult.data.address}`,
        };
        res.json(result);
      } else if (aiResult.action === "update_payment" && aiResult.data) {
        const properties = await readPropertiesFromSheet(SPREADSHEET_ID);
        const propertyIndex = properties.findIndex(p => 
          p.id === aiResult.data.propertyId || 
          p.address.includes(aiResult.data.address) ||
          p.tenant.includes(aiResult.data.tenant)
        );
        
        if (propertyIndex >= 0) {
          await updatePropertyInSheet(propertyIndex, {
            paymentStatus: aiResult.data.paymentStatus || "оплачено",
            lastPaymentDate: new Date().toISOString().split('T')[0],
          }, SPREADSHEET_ID);
          
          const result: AIProcessingResult = {
            success: true,
            message: `Обновлен статус оплаты для ${properties[propertyIndex].address}`,
          };
          res.json(result);
        } else {
          const result: AIProcessingResult = {
            success: false,
            message: "",
            error: "Объект не найден",
          };
          res.json(result);
        }
      } else if (aiResult.action === "query") {
        const result: AIProcessingResult = {
          success: true,
          message: `Запрос обработан: ${aiResult.data?.query || message}`,
        };
        res.json(result);
      } else {
        const result: AIProcessingResult = {
          success: false,
          message: "",
          error: "Не удалось распознать действие",
        };
        res.json(result);
      }
    } catch (error: any) {
      console.error("Error processing text:", error);
      const result: AIProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Failed to process text",
      };
      res.status(500).json(result);
    }
  });

  // Process voice input
  app.post("/api/process-voice", upload.single("audio"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ 
          success: false, 
          error: "Аудиофайл обязателен" 
        });
      }

      if (!process.env.ASSEMBLYAI_API_KEY) {
        return res.status(400).json({
          success: false,
          error: "ASSEMBLYAI_API_KEY не настроен. Добавьте ключ в Secrets для использования голосового ввода.",
        });
      }

      // 1. Транскрибируем аудио в текст через AssemblyAI
      console.log("🎤 Транскрипция аудио...");
      const transcribedText = await transcribeAudio(req.file.buffer, "ru");
      console.log("✅ Транскрипция завершена:", transcribedText);

      // 2. Обрабатываем текст через OpenAI как обычный текстовый ввод
      const aiResponse = await processTextWithAI(transcribedText);
      
      // 3. Обрабатываем результат так же как в /api/process-text
      if (!SPREADSHEET_ID) {
        return res.json({
          success: true,
          message: `Распознано: "${transcribedText}". Google Sheets не настроен.`,
        });
      }

      if (aiResponse.action === "add_property") {
        await writePropertyToSheet({
          address: aiResponse.data.address || '',
          tenant: aiResponse.data.tenant || '',
          contractDate: aiResponse.data.contractDate || new Date().toISOString().split('T')[0],
          rentAmount: aiResponse.data.rentAmount || 0,
          paymentDueDate: aiResponse.data.paymentDueDate || new Date().toISOString().split('T')[0],
          paymentStatus: aiResponse.data.paymentStatus || 'ожидается',
          lastPaymentDate: aiResponse.data.lastPaymentDate,
          notes: aiResponse.data.notes || '',
        }, SPREADSHEET_ID);
        
        res.json({
          success: true,
          message: `Новый объект добавлен: ${aiResponse.data.address}`,
        });
      } else if (aiResponse.action === "update_payment") {
        const properties = await readPropertiesFromSheet(SPREADSHEET_ID);
        const propertyToUpdate = properties.find(p => 
          p.tenant.toLowerCase().includes((aiResponse.data.tenant || '').toLowerCase()) ||
          p.address.toLowerCase().includes((aiResponse.data.address || '').toLowerCase())
        );
        
        if (propertyToUpdate) {
          // Find the row index in the sheet
          const properties = await readPropertiesFromSheet(SPREADSHEET_ID);
          const rowIndex = properties.findIndex(p => p.id === propertyToUpdate.id);
          
          if (rowIndex >= 0) {
            await updatePropertyInSheet(rowIndex, {
              paymentStatus: 'оплачено',
              lastPaymentDate: new Date().toISOString().split('T')[0],
            }, SPREADSHEET_ID);
          }
          
          res.json({
            success: true,
            message: `Статус оплаты обновлен для ${propertyToUpdate.address}`,
          });
        } else {
          res.json({
            success: false,
            error: "Объект не найден",
          });
        }
      } else {
        res.json({
          success: true,
          message: `Запрос обработан. Распознано: "${transcribedText}"`,
        });
      }
    } catch (error: any) {
      console.error("Error processing voice:", error);
      const result: AIProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Не удалось обработать голосовой ввод",
      };
      res.status(500).json(result);
    }
  });

  // Process document upload
  app.post("/api/process-document", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ 
          success: false, 
          error: "File is required" 
        });
      }

      if (!SPREADSHEET_ID) {
        return res.status(400).json({ 
          success: false, 
          error: "Google Sheets не настроен. Установите GOOGLE_SHEET_ID в переменных окружения." 
        });
      }
      
      // Process with AI vision
      const aiResult = await processDocumentWithAI(req.file.buffer);
      
      if (aiResult.documentType === "payment_receipt" && aiResult.data) {
        // Find property and update payment status
        const properties = await readPropertiesFromSheet(SPREADSHEET_ID);
        const propertyIndex = properties.findIndex(p => 
          (aiResult.data.propertyAddress && p.address.includes(aiResult.data.propertyAddress)) ||
          (aiResult.data.payer && p.tenant.includes(aiResult.data.payer))
        );
        
        if (propertyIndex >= 0) {
          await updatePropertyInSheet(propertyIndex, {
            paymentStatus: "оплачено",
            lastPaymentDate: aiResult.data.date || new Date().toISOString().split('T')[0],
          }, SPREADSHEET_ID);
          
          const result: DocumentProcessingResult = {
            success: true,
            message: `Платеж обработан: ${aiResult.data.amount} ₽ от ${aiResult.data.payer}`,
            extractedData: aiResult.data,
          };
          res.json(result);
        } else {
          const result: DocumentProcessingResult = {
            success: true,
            message: "Платеж распознан, но объект не найден в системе",
            extractedData: aiResult.data,
          };
          res.json(result);
        }
      } else if (aiResult.documentType === "contract" && aiResult.data) {
        // Add new property from contract
        await writePropertyToSheet({
          address: aiResult.data.address || "",
          tenant: aiResult.data.tenant || "",
          contractDate: aiResult.data.contractDate || new Date().toISOString().split('T')[0],
          rentAmount: aiResult.data.rentAmount || 0,
          paymentDueDate: aiResult.data.paymentDueDate || new Date().toISOString().split('T')[0],
          paymentStatus: "ожидается",
        }, SPREADSHEET_ID);
        
        const result: DocumentProcessingResult = {
          success: true,
          message: `Новый договор добавлен: ${aiResult.data.address}`,
          extractedData: aiResult.data,
        };
        res.json(result);
      } else {
        const result: DocumentProcessingResult = {
          success: false,
          message: "",
          error: "Не удалось распознать тип документа",
        };
        res.json(result);
      }
    } catch (error: any) {
      console.error("Error processing document:", error);
      const result: DocumentProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Failed to process document",
      };
      res.status(500).json(result);
    }
  });

  // User Settings API endpoints
  
  // Get user settings
  app.get("/api/user-settings/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const settings = await userSettingsStorage.getOrCreateUserSettings(userId);
      res.json(settings);
    } catch (error: any) {
      console.error("Error getting user settings:", error);
      res.status(500).json({ error: error.message || "Failed to get user settings" });
    }
  });

  // Update spreadsheet
  app.post("/api/user-settings/:userId/spreadsheet", async (req, res) => {
    try {
      const { userId } = req.params;
      
      // Validate request body
      const validation = updateSpreadsheetRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { spreadsheetId, spreadsheetName } = validation.data;

      const settings = await userSettingsStorage.updateSpreadsheet(
        userId,
        spreadsheetId,
        spreadsheetName
      );

      res.json(settings);
    } catch (error: any) {
      console.error("Error updating spreadsheet:", error);
      res.status(500).json({ error: error.message || "Failed to update spreadsheet" });
    }
  });

  // Update field mapping
  app.post("/api/user-settings/:userId/field-mapping", async (req, res) => {
    try {
      const { userId } = req.params;
      
      // Validate request body
      const validation = updateFieldMappingRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { fieldMapping } = validation.data;

      const settings = await userSettingsStorage.updateFieldMapping(
        userId,
        fieldMapping
      );

      res.json(settings);
    } catch (error: any) {
      console.error("Error updating field mapping:", error);
      res.status(500).json({ error: error.message || "Failed to update field mapping" });
    }
  });

  // Update OAuth tokens
  app.post("/api/user-settings/:userId/oauth-tokens", async (req, res) => {
    try {
      const { userId } = req.params;
      
      // Validate request body
      const validation = updateOAuthTokensRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { access_token, refresh_token, expiry_date } = validation.data;

      const settings = await userSettingsStorage.updateOAuthTokens(userId, {
        access_token,
        refresh_token,
        expiry_date,
      });

      res.json(settings);
    } catch (error: any) {
      console.error("Error updating OAuth tokens:", error);
      res.status(500).json({ error: error.message || "Failed to update OAuth tokens" });
    }
  });

  // Delete user settings
  app.delete("/api/user-settings/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const deleted = await userSettingsStorage.deleteUserSettings(userId);

      if (!deleted) {
        return res.status(404).json({ error: "User settings not found" });
      }

      res.json({ success: true });
    } catch (error: any) {
      console.error("Error deleting user settings:", error);
      res.status(500).json({ error: error.message || "Failed to delete user settings" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
