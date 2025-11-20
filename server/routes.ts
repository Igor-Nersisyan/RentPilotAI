import type { Express } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
// Legacy static-column sheet functions (deprecated - use google-oauth.ts functions instead)
import { 
  processTextWithAI, 
  processDocumentWithAI
} from "./openai-client";
import { transcribeAudio } from "./assemblyai-client";
import { userSettingsStorage } from "./storage";
import {
  getAuthUrl,
  getTokensFromCode,
  listSpreadsheets,
  refreshAccessToken,
  getSheetHeaders,
  readPropertiesWithMapping,
  writePropertyWithMapping,
  updatePropertyWithMapping,
  deletePropertyWithMapping,
  createTemplateSpreadsheet,
  type SheetProperty,
} from "./google-oauth";
import { 
  type Property, 
  type DashboardStats, 
  type UpcomingEvent, 
  type Debtor,
  type AIProcessingResult,
  type DocumentProcessingResult,
  type SpreadsheetInfo,
  updateSpreadsheetRequestSchema,
  updateFieldMappingRequestSchema,
  updateOAuthTokensRequestSchema,
} from "@shared/schema";

const upload = multer({ storage: multer.memoryStorage() });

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
    customFields: sheetProp.customFields, // Pass through custom fields
  };
}

/**
 * Required canonical fields for proper system operation
 * Note: "id" is optional - readPropertiesWithMapping uses row index as fallback
 */
const REQUIRED_FIELDS = ["address", "tenant", "rentAmount", "paymentDueDate", "paymentStatus"];

/**
 * Validates that fieldMapping contains all required canonical fields
 * fieldMapping format: { "Sheet Header": "canonicalField" }
 */
function validateFieldMapping(fieldMapping: Record<string, string> | undefined): string | null {
  if (!fieldMapping) {
    return "Маппинг полей не настроен";
  }

  const mappedFields = Object.values(fieldMapping);
  const missingFields = REQUIRED_FIELDS.filter(field => !mappedFields.includes(field));
  if (missingFields.length > 0) {
    return `Не настроены обязательные поля: ${missingFields.join(", ")}. Пожалуйста, настройте соответствие полей`;
  }

  return null;
}

/**
 * Type guard and validator that ensures fieldMapping is valid and not undefined
 * Returns null if validation fails (caller should check and return early)
 */
function getValidatedFieldMapping(
  fieldMapping: Record<string, string> | undefined
): Record<string, string> | null {
  const error = validateFieldMapping(fieldMapping);
  if (error) {
    return null;
  }
  return fieldMapping!; // TypeScript knows it's not undefined after the check above
}

/**
 * Helper function to get user settings with token refresh
 * Normalizes empty fieldMapping to null for consistent validation
 */
async function getUserSettingsWithToken(userId: string) {
  const settings = await userSettingsStorage.getUserSettings(userId);

  if (!settings?.oauthTokens?.access_token) {
    return null;
  }

  // Check if token is expired and refresh if needed
  let accessToken = settings.oauthTokens.access_token;
  if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
    if (settings.oauthTokens.refresh_token) {
      console.log(`[OAuth] Refreshing expired token for user ${userId}`);
      const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);

      await userSettingsStorage.updateOAuthTokens(userId, {
        access_token: newTokens.access_token!,
        refresh_token: newTokens.refresh_token,
        expiry_date: newTokens.expiry_date,
      });

      accessToken = newTokens.access_token!;
      console.log(`[OAuth] Token refreshed for user ${userId}`);
    } else {
      return null;
    }
  }

  // Normalize empty fieldMapping to undefined for consistent validation
  const normalizedSettings = {
    ...settings,
    fieldMapping: settings.fieldMapping && Object.keys(settings.fieldMapping).length > 0 
      ? settings.fieldMapping 
      : undefined,
  };

  return { settings: normalizedSettings, accessToken };
}

export async function registerRoutes(app: Express): Promise<Server> {

  // Delete property
  app.delete("/api/properties/:propertyId", async (req, res) => {
    try {
      const { propertyId } = req.params;
      const userId = (req.query.userId as string) || "demo-user";

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      // Get all properties to find the row index
      const properties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );

      const propertyIndex = properties.findIndex(p => p.id === propertyId);

      if (propertyIndex === -1) {
        return res.status(404).json({ error: "Объект не найден" });
      }

      // Delete the row from Google Sheets
      await deletePropertyWithMapping(
        accessToken,
        settings.spreadsheetId,
        propertyIndex
      );

      res.json({ success: true, message: "Объект удален" });
    } catch (error: any) {
      if (res.headersSent) return;
      console.error("Error deleting property:", error);
      res.status(500).json({ error: error.message || "Failed to delete property" });
    }
  });

  // Get all properties (with dynamic field mapping)
  app.get("/api/properties", async (req, res) => {
    try {
      const userId = (req.query.userId as string) || "demo-user";

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
      const properties = sheetProperties.map(convertSheetPropertyToProperty);
      res.json(properties);
    } catch (error: any) {
      if (res.headersSent) return;
      console.error("Error reading properties:", error);
      res.status(500).json({ error: error.message || "Failed to read properties" });
    }
  });

  // Get dashboard statistics (with dynamic field mapping)
  app.get("/api/dashboard-stats", async (req, res) => {
    try {
      const userId = (req.query.userId as string) || "demo-user";

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
      const properties = sheetProperties.map(convertSheetPropertyToProperty);

      const stats: DashboardStats = {
        totalProperties: properties.length,
        totalRevenue: properties.reduce((sum, p) => sum + p.rentAmount, 0),
        occupancyRate: properties.length > 0 ? 100 : 0,
        pendingPayments: properties.filter(p => p.paymentStatus !== "paid").length,
      };

      res.json(stats);
    } catch (error: any) {
      if (res.headersSent) return;
      console.error("Error getting stats:", error);
      res.status(500).json({ error: error.message || "Failed to get statistics" });
    }
  });

  // Get upcoming events (with dynamic field mapping)
  app.get("/api/upcoming-events", async (req, res) => {
    try {
      const userId = (req.query.userId as string) || "demo-user";

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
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
      if (res.headersSent) return;
      console.error("Error getting events:", error);
      res.status(500).json({ error: error.message || "Failed to get events" });
    }
  });

  // Get debtors (with dynamic field mapping)
  app.get("/api/debtors", async (req, res) => {
    try {
      const userId = (req.query.userId as string) || "demo-user";

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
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
      if (res.headersSent) return;
      console.error("Error getting debtors:", error);
      res.status(500).json({ error: error.message || "Failed to get debtors" });
    }
  });

  // Process text input with AI (with dynamic field mapping)
  app.post("/api/process-text", async (req, res) => {
    try {
      const { message } = req.body;
      const userId = (req.body.userId as string) || "demo-user";

      if (!message) {
        return res.status(400).json({ 
          success: false, 
          error: "Message is required" 
        });
      }

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          success: false, 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          success: false, 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      // Get all properties first for AI context
      const properties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );

      // Process with AI (передаём всю таблицу для контекста)
      const aiResult = await processTextWithAI(message, validatedMapping, properties);

      console.log(`[AI Text] Received action: ${aiResult.action || 'multiple'}`, JSON.stringify(aiResult).slice(0, 200));

      // Handle multiple actions
      if (aiResult.actions && Array.isArray(aiResult.actions)) {
        const results = [];
        for (const actionItem of aiResult.actions) {
          if (actionItem.action === "add_column" && actionItem.data) {
            const { addColumnToSheet } = await import("./google-oauth");
            await addColumnToSheet(
              accessToken,
              settings.spreadsheetId,
              actionItem.data.columnName
            );

            const customFields = settings.customFields || [];
            const fieldType = actionItem.data.columnType || "text";
            if (!customFields.some(f => f.name === actionItem.data.columnName)) {
              customFields.push({
                name: actionItem.data.columnName,
                type: fieldType as "text" | "number" | "date",
              });
              await userSettingsStorage.updateCustomFields(userId, customFields);
            }
            results.push(`Колонка "${actionItem.data.columnName}" добавлена`);
          } else if (actionItem.action === "batch_update_field" && actionItem.data) {
            // Update field for all properties
            const properties = await readPropertiesWithMapping(
              accessToken,
              settings.spreadsheetId,
              validatedMapping
            );

            for (let i = 0; i < properties.length; i++) {
              const updateData: any = {};
              updateData[actionItem.data.field] = actionItem.data.value;
              await updatePropertyWithMapping(
                accessToken,
                settings.spreadsheetId,
                validatedMapping,
                i,
                updateData
              );
            }
            results.push(`Поле "${actionItem.data.field}" обновлено для всех объектов: ${actionItem.data.value}`);
          }
        }

        const result: AIProcessingResult = {
          success: true,
          message: results.join('. '),
        };
        return res.json(result);
      }

      // Handle different actions
      if (aiResult.action === "batch_add_property" && aiResult.entries && Array.isArray(aiResult.entries)) {
        // Массовое добавление объектов
        let addedCount = 0;
        for (const entry of aiResult.entries) {
          await writePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            {
              address: entry.address || "",
              tenant: entry.tenant || "",
              contractDate: entry.contractDate || new Date().toISOString().split('T')[0],
              rentAmount: entry.rentAmount || 0,
              paymentDueDate: entry.paymentDueDate || new Date().toISOString().split('T')[0],
              paymentStatus: entry.paymentStatus || "ожидается",
              lastPaymentDate: entry.lastPaymentDate,
              notes: entry.notes,
            }
          );
          addedCount++;
        }

        const result: AIProcessingResult = {
          success: true,
          message: `Добавлено объектов: ${addedCount}`,
        };
        res.json(result);
      } else if (aiResult.action === "add_property" && aiResult.data) {
        await writePropertyWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          {
            address: aiResult.data.address || "",
            tenant: aiResult.data.tenant || "",
            contractDate: aiResult.data.contractDate || new Date().toISOString().split('T')[0],
            rentAmount: aiResult.data.rentAmount || 0,
            paymentDueDate: aiResult.data.paymentDueDate || new Date().toISOString().split('T')[0],
            paymentStatus: aiResult.data.paymentStatus || "ожидается",
            lastPaymentDate: aiResult.data.lastPaymentDate,
            notes: aiResult.data.notes,
          }
        );

        const result: AIProcessingResult = {
          success: true,
          message: `Добавлен новый объект: ${aiResult.data.address}`,
        };
        res.json(result);
      } else if (aiResult.action === "update_payment" && aiResult.data) {
        // properties уже загружены выше
        const findProperty = (searchTenant?: string, searchAddress?: string) => {
          if (!searchTenant && !searchAddress) return -1;

          let bestScore = 0;
          let bestIndex = -1;

          properties.forEach((p, index) => {
            let score = 0;

            if (searchTenant) {
              const tenant = p.tenant.toLowerCase();
              const search = searchTenant.toLowerCase();

              if (tenant === search) {
                score += 100;
              } else if (tenant.includes(search) || search.includes(tenant)) {
                score += 50;
              } else {
                const searchWords = search.split(/\s+/).filter(w => w.length > 2);
                const matchedWords = searchWords.filter(word => tenant.includes(word));
                score += matchedWords.length * 20;
              }
            }

            if (searchAddress) {
              const address = p.address.toLowerCase();
              const search = searchAddress.toLowerCase();

              if (address.includes(search) || search.includes(address)) {
                score += 30;
              }
            }

            if (score > bestScore) {
              bestScore = score;
              bestIndex = index;
            }
          });

          return bestScore >= 20 ? bestIndex : -1;
        };

        const propertyIndex = findProperty(aiResult.data.tenant, aiResult.data.address);

        if (propertyIndex >= 0) {
          const property = properties[propertyIndex];
          const paymentDate = aiResult.data.paymentDate || new Date().toISOString().split('T')[0];

          await updatePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            propertyIndex,
            {
              paymentStatus: aiResult.data.paymentStatus || "оплачено",
              lastPaymentDate: paymentDate,
            }
          );

          const result: AIProcessingResult = {
            success: true,
            message: `Обновлен статус оплаты для ${property.address} (${property.tenant}). Дата оплаты: ${paymentDate}`,
          };
          res.json(result);
        } else {
          const tenantsList = properties.map(p => `${p.tenant} (${p.address})`).join(', ');
          const result: AIProcessingResult = {
            success: false,
            message: "",
            error: `Объект не найден. Искали: ${aiResult.data.tenant || 'не указано'}. Доступные: ${tenantsList}`,
          };
          res.json(result);
        }
      } else if (aiResult.action === "update_field" && aiResult.data) {
        // properties уже загружены выше
        const findProperty = (searchTenant?: string, searchAddress?: string) => {
          if (!searchTenant && !searchAddress) return -1;

          return properties.findIndex(p => {
            const tenantMatch = searchTenant && 
              (p.tenant.toLowerCase().includes(searchTenant.toLowerCase()) ||
               searchTenant.toLowerCase().includes(p.tenant.toLowerCase()) ||
               searchTenant.toLowerCase().split(/\s+/).some(word => 
                 word.length > 2 && p.tenant.toLowerCase().includes(word)
               ));

            const addressMatch = searchAddress && 
              (p.address.toLowerCase().includes(searchAddress.toLowerCase()) ||
               searchAddress.toLowerCase().includes(p.address.toLowerCase()));

            return tenantMatch || addressMatch;
          });
        };

        const propertyIndex = findProperty(aiResult.data.tenant, aiResult.data.address);

        if (propertyIndex >= 0) {
          const property = properties[propertyIndex];
          const fieldName = aiResult.data.field;
          const newValue = aiResult.data.value;

          // Map canonical field name to update
          const updateData: any = {};
          updateData[fieldName] = newValue;

          await updatePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            propertyIndex,
            updateData
          );

          const result: AIProcessingResult = {
            success: true,
            message: `Обновлено поле "${fieldName}" для ${property.address} (${property.tenant}): ${newValue}`,
          };
          res.json(result);
        } else {
          const result: AIProcessingResult = {
            success: false,
            message: "",
            error: `Объект не найден. Попробуйте указать точнее.${aiResult.data.tenant ? ` Искали: ${aiResult.data.tenant}` : ''}${aiResult.data.address ? ` ${aiResult.data.address}` : ''}`,
          };
          res.json(result);
        }
      } else if (aiResult.action === "delete_property" && aiResult.data) {
        // properties уже загружены выше
        // Flexible search function with partial matching and typo tolerance
        const findProperty = (searchTenant?: string, searchAddress?: string) => {
          if (!searchTenant && !searchAddress) return -1;

          return properties.findIndex(p => {
            const tenantMatch = searchTenant && 
              (p.tenant.toLowerCase().includes(searchTenant.toLowerCase()) ||
               searchTenant.toLowerCase().includes(p.tenant.toLowerCase()) ||
               // Split and check word-by-word for better matching
               searchTenant.toLowerCase().split(/\s+/).some(word => 
                 word.length > 2 && p.tenant.toLowerCase().includes(word)
               ));

            const addressMatch = searchAddress && 
              (p.address.toLowerCase().includes(searchAddress.toLowerCase()) ||
               searchAddress.toLowerCase().includes(p.address.toLowerCase()));

            return tenantMatch || addressMatch;
          });
        };

        const propertyIndex = findProperty(aiResult.data.tenant, aiResult.data.address);

        if (propertyIndex >= 0) {
          const deletedProperty = properties[propertyIndex];
          await deletePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            propertyIndex
          );

          const result: AIProcessingResult = {
            success: true,
            message: `Объект удалён: ${deletedProperty.address} (${deletedProperty.tenant})`,
          };
          res.json(result);
        } else {
          const result: AIProcessingResult = {
            success: false,
            message: "",
            error: `Объект не найден. Попробуйте указать точнее: имя арендатора или адрес.${aiResult.data.tenant ? ` Искали: ${aiResult.data.tenant}` : ''}${aiResult.data.address ? ` ${aiResult.data.address}` : ''}`,
          };
          res.json(result);
        }
      } else if (aiResult.action === "add_column" && aiResult.data) {
        const { addColumnToSheet } = await import("./google-oauth");
        await addColumnToSheet(
          accessToken,
          settings.spreadsheetId,
          aiResult.data.columnName
        );

        // Добавляем кастомное поле в настройки пользователя
        const customFields = settings.customFields || [];
        const fieldType = aiResult.data.columnType || "text";
        if (!customFields.some(f => f.name === aiResult.data.columnName)) {
          customFields.push({
            name: aiResult.data.columnName,
            type: fieldType as "text" | "number" | "date",
          });
          await userSettingsStorage.updateCustomFields(userId, customFields);
        }

        res.json({
          success: true,
          message: `Колонка "${aiResult.data.columnName}" добавлена в таблицу`,
        });
      } else if (aiResult.action === "delete_column" && aiResult.data) {
        const { deleteColumnFromSheet } = await import("./google-oauth");
        await deleteColumnFromSheet(
          accessToken,
          settings.spreadsheetId,
          aiResult.data.columnName
        );

        // Удаляем из кастомных полей, если есть
        const customFields = settings.customFields || [];
        const updatedFields = customFields.filter(f => f.name !== aiResult.data.columnName);
        if (updatedFields.length !== customFields.length) {
          await userSettingsStorage.updateCustomFields(userId, updatedFields);
        }

        res.json({
          success: true,
          message: `Колонка "${aiResult.data.columnName}" удалена из таблицы`,
        });
      } else if (aiResult.action === "query") {
        res.json({
          success: true,
          message: `Запрос обработан: ${aiResult.data?.query || message}`,
        });
      } else {
        // Неизвестное действие - показываем что AI распознал
        const result: AIProcessingResult = {
          success: false,
          message: "",
          error: `Не удалось распознать действие. AI вернул: "${aiResult.action}". Попробуйте переформулировать запрос, например: "Добавить объект по адресу ... арендатор ... аренда 50000"`,
        };
        console.log(`[AI Text] Unknown action: ${aiResult.action}`, aiResult);
        res.json(result);
      }
    } catch (error: any) {
      if (res.headersSent) return;
      console.error("Error processing text:", error);
      const result: AIProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Failed to process text",
      };
      res.status(500).json(result);
    }
  });

  // Process voice input (with dynamic field mapping)
  app.post("/api/process-voice", upload.single("audio"), async (req, res) => {
    const requestStartTime = Date.now();
    console.log(`[Voice] 🎤 Request received at ${new Date().toISOString()}`);

    try {
      const userId = (req.body.userId as string) || "demo-user";

      if (!req.file) {
        console.error(`[Voice] ❌ No audio file provided`);
        return res.status(400).json({ 
          success: false, 
          error: "Аудиофайл обязателен" 
        });
      }

      console.log(`[Voice] 📁 Audio file size: ${req.file.size} bytes`);

      if (!process.env.ASSEMBLYAI_API_KEY) {
        console.error(`[Voice] ❌ ASSEMBLYAI_API_KEY not configured`);
        return res.status(400).json({
          success: false,
          error: "ASSEMBLYAI_API_KEY not configured. Add the key in Secrets to use voice input.",
        });
      }

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          success: false, 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          success: false, 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      // 1. Транскрибируем аудио в текст через AssemblyAI
      console.log(`[Voice] 🎤 Starting transcription...`);
      const transcribedText = await transcribeAudio(req.file.buffer, "ru");
      console.log(`[Voice] ✅ Transcription completed in ${Date.now() - requestStartTime}ms:`, transcribedText.substring(0, 100));

      // Validate transcription result
      if (!transcribedText || transcribedText.trim().length === 0) {
        console.error(`[Voice] ❌ Empty transcription result`);
        return res.json({
          success: false,
          error: "Не удалось распознать речь. Попробуйте говорить громче и четче.",
        });
      }

      // 2. Получаем таблицу для контекста
      const properties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );

      // 3. Обрабатываем текст через OpenAI как обычный текстовый ввод
      console.log(`[Voice] 🤖 Processing with AI...`);
      const aiResponse = await processTextWithAI(transcribedText, validatedMapping, properties);

      console.log(`[Voice AI] Received action: ${aiResponse.action || 'multiple'}`, JSON.stringify(aiResponse).slice(0, 200));

      // Handle multiple actions
      if (aiResponse.actions && Array.isArray(aiResponse.actions)) {
        const results = [];
        for (const actionItem of aiResponse.actions) {
          if (actionItem.action === "add_column" && actionItem.data) {
            const { addColumnToSheet } = await import("./google-oauth");
            await addColumnToSheet(
              accessToken,
              settings.spreadsheetId,
              actionItem.data.columnName
            );

            const customFields = settings.customFields || [];
            const fieldType = actionItem.data.columnType || "text";
            if (!customFields.some(f => f.name === actionItem.data.columnName)) {
              customFields.push({
                name: actionItem.data.columnName,
                type: fieldType as "text" | "number" | "date",
              });
              await userSettingsStorage.updateCustomFields(userId, customFields);
            }
            results.push(`Колонка "${actionItem.data.columnName}" добавлена`);
          } else if (actionItem.action === "batch_update_field" && actionItem.data) {
            // Update field for all properties
            const properties = await readPropertiesWithMapping(
              accessToken,
              settings.spreadsheetId,
              validatedMapping
            );

            for (let i = 0; i < properties.length; i++) {
              const updateData: any = {};
              updateData[actionItem.data.field] = actionItem.data.value;
              await updatePropertyWithMapping(
                accessToken,
                settings.spreadsheetId,
                validatedMapping,
                i,
                updateData
              );
            }
            results.push(`Поле "${actionItem.data.field}" обновлено для всех объектов: ${actionItem.data.value}`);
          }
        }

        return res.json({
          success: true,
          message: results.join('. '),
        });
      }

      if (aiResponse.action === "add_column" && aiResponse.data) {
        const { addColumnToSheet } = await import("./google-oauth");
        await addColumnToSheet(
          accessToken,
          settings.spreadsheetId,
          aiResponse.data.columnName
        );

        // Добавляем кастомное поле в настройки пользователя
        const customFields = settings.customFields || [];
        const fieldType = aiResponse.data.columnType || "text";
        if (!customFields.some(f => f.name === aiResponse.data.columnName)) {
          customFields.push({
            name: aiResponse.data.columnName,
            type: fieldType as "text" | "number" | "date",
          });
          await userSettingsStorage.updateCustomFields(userId, customFields);
        }

        return res.json({
          success: true,
          message: `Колонка "${aiResponse.data.columnName}" добавлена в таблицу`,
        });
      } else if (aiResponse.action === "batch_add_property" && aiResponse.entries && Array.isArray(aiResponse.entries)) {
        // Массовое добавление объектов
        let addedCount = 0;
        for (const entry of aiResponse.entries) {
          await writePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            {
              address: entry.address || "",
              tenant: entry.tenant || "",
              contractDate: entry.contractDate || new Date().toISOString().split('T')[0],
              rentAmount: entry.rentAmount || 0,
              paymentDueDate: entry.paymentDueDate || new Date().toISOString().split('T')[0],
              paymentStatus: entry.paymentStatus || "ожидается",
              lastPaymentDate: entry.lastPaymentDate,
              notes: entry.notes,
            }
          );
          addedCount++;
        }

        res.json({
          success: true,
          message: `Добавлено объектов: ${addedCount}`,
        });
      } else if (aiResponse.action === "add_property" && aiResponse.data) {
        await writePropertyWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          {
            address: aiResponse.data.address || '',
            tenant: aiResponse.data.tenant || '',
            contractDate: aiResponse.data.contractDate || new Date().toISOString().split('T')[0],
            rentAmount: aiResponse.data.rentAmount || 0,
            paymentDueDate: aiResponse.data.paymentDueDate || new Date().toISOString().split('T')[0],
            paymentStatus: aiResponse.data.paymentStatus || 'ожидается',
            lastPaymentDate: aiResponse.data.lastPaymentDate,
            notes: aiResponse.data.notes || '',
          }
        );

        res.json({
          success: true,
          message: `Новый объект добавлен: ${aiResponse.data.address}`,
        });
      } else if (aiResponse.action === "update_payment" && aiResponse.data) {
        // properties уже загружены выше
        // Advanced search with partial matching
        const findProperty = (searchTenant?: string, searchAddress?: string) => {
          if (!searchTenant && !searchAddress) return -1;

          let bestScore = 0;
          let bestIndex = -1;

          properties.forEach((p, index) => {
            let score = 0;

            if (searchTenant) {
              const tenant = p.tenant.toLowerCase();
              const search = searchTenant.toLowerCase();

              if (tenant === search) {
                score += 100;
              } else if (tenant.includes(search) || search.includes(tenant)) {
                score += 50;
              } else {
                const searchWords = search.split(/\s+/).filter(w => w.length > 2);
                const matchedWords = searchWords.filter(word => tenant.includes(word));
                score += matchedWords.length * 20;
              }
            }

            if (searchAddress) {
              const address = p.address.toLowerCase();
              const search = searchAddress.toLowerCase();

              if (address.includes(search) || search.includes(address)) {
                score += 30;
              }
            }

            if (score > bestScore) {
              bestScore = score;
              bestIndex = index;
            }
          });

          return bestScore >= 20 ? bestIndex : -1;
        };

        const propertyIndex = findProperty(aiResponse.data.tenant, aiResponse.data.address);

        if (propertyIndex >= 0) {
          const property = properties[propertyIndex];
          const paymentDate = aiResponse.data.paymentDate || new Date().toISOString().split('T')[0];

          await updatePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            propertyIndex,
            {
              paymentStatus: 'оплачено',
              lastPaymentDate: paymentDate,
            }
          );

          res.json({
            success: true,
            message: `Статус оплаты обновлен для ${property.address} (${property.tenant}). Дата оплаты: ${paymentDate}`,
          });
        } else {
          const tenantsList = properties.map(p => `${p.tenant} (${p.address})`).join(', ');
          res.json({
            success: false,
            error: `Объект не найден. Искали: ${aiResponse.data.tenant || 'не указано'}. Доступные: ${tenantsList}`,
          });
        }
      } else if (aiResponse.action === "update_field" && aiResponse.data) {
        // properties уже загружены выше
        // Advanced search with scoring
        const findBestMatch = (searchTenant?: string, searchAddress?: string) => {
          if (!searchTenant && !searchAddress) return -1;

          let bestScore = 0;
          let bestIndex = -1;

          properties.forEach((p, index) => {
            let score = 0;

            if (searchTenant) {
              const tenant = p.tenant.toLowerCase();
              const search = searchTenant.toLowerCase();

              if (tenant === search) {
                score += 100;
              } else if (tenant.includes(search) || search.includes(tenant)) {
                score += 50;
              } else {
                const searchWords = search.split(/\s+/).filter(w => w.length > 2);
                const matchedWords = searchWords.filter(word => tenant.includes(word));
                score += matchedWords.length * 20;
              }
            }

            if (searchAddress) {
              const address = p.address.toLowerCase();
              const search = searchAddress.toLowerCase();

              if (address.includes(search) || search.includes(address)) {
                score += 30;
              }
            }

            if (score > bestScore) {
              bestScore = score;
              bestIndex = index;
            }
          });

          return bestScore >= 20 ? bestIndex : -1;
        };

        const propertyIndex = findBestMatch(aiResponse.data.tenant, aiResponse.data.address);

        if (propertyIndex >= 0) {
          const property = properties[propertyIndex];
          const fieldName = aiResponse.data.field;
          const newValue = aiResponse.data.value;

          const updateData: any = {};
          updateData[fieldName] = newValue;

          await updatePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            propertyIndex,
            updateData
          );

          res.json({
            success: true,
            message: `Обновлено поле "${fieldName}" для ${property.address} (${property.tenant}): ${newValue}`,
          });
        } else {
          const tenantsList = properties.map(p => `${p.tenant} (${p.address})`).join(', ');
          res.json({
            success: false,
            error: `Объект не найден. Искали: ${aiResponse.data.tenant || 'не указано'}, адрес: ${aiResponse.data.address || 'не указано'}. Доступные: ${tenantsList}`,
          });
        }
      } else if (aiResponse.action === "delete_property" && aiResponse.data) {
        // properties уже загружены выше
        // Advanced search with scoring: match by tenant, address, and rentAmount
        const findBestMatch = (searchTenant?: string, searchAddress?: string, searchRentAmount?: number) => {
          if (!searchTenant && !searchAddress && !searchRentAmount) return -1;

          let bestScore = 0;
          let bestIndex = -1;

          properties.forEach((p, index) => {
            let score = 0;

            // Tenant matching (highest priority)
            if (searchTenant) {
              const tenant = p.tenant.toLowerCase();
              const search = searchTenant.toLowerCase();

              if (tenant === search) {
                score += 100; // Exact match
              } else if (tenant.includes(search) || search.includes(tenant)) {
                score += 50; // Partial match
              } else {
                // Word-by-word matching
                const searchWords = search.split(/\s+/).filter(w => w.length > 2);
                const matchedWords = searchWords.filter(word => tenant.includes(word));
                score += matchedWords.length * 20;
              }
            }

            // Address matching
            if (searchAddress) {
              const address = p.address.toLowerCase();
              const search = searchAddress.toLowerCase();

              if (address.includes(search) || search.includes(address)) {
                score += 30;
              }
            }

            // Rent amount matching (exact match gives bonus)
            if (searchRentAmount && p.rentAmount === searchRentAmount) {
              score += 40;
            }

            if (score > bestScore) {
              bestScore = score;
              bestIndex = index;
            }
          });

          // Return match only if score is significant (at least 20 points)
          return bestScore >= 20 ? bestIndex : -1;
        };

        const propertyIndex = findBestMatch(
          aiResponse.data.tenant, 
          aiResponse.data.address,
          aiResponse.data.rentAmount
        );

        if (propertyIndex >= 0) {
          const deletedProperty = properties[propertyIndex];
          await deletePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            propertyIndex
          );

          res.json({
            success: true,
            message: `Объект удалён: ${deletedProperty.address} (${deletedProperty.tenant})`,
          });
        } else {
          // Show available tenants for better debugging
          const tenantsList = properties.map(p => `${p.tenant} (${p.address}, ${p.rentAmount}₽)`).join(', ');
          res.json({
            success: false,
            error: `Объект не найден. Искали: ${aiResponse.data.tenant || 'не указано'}, адрес: ${aiResponse.data.address || 'не указано'}, аренда: ${aiResponse.data.rentAmount || 'не указано'}. Доступные объекты: ${tenantsList}`,
          });
        }
      } else if (aiResponse.action === "add_column" && aiResponse.data) {
        const { addColumnToSheet } = await import("./google-oauth");
        await addColumnToSheet(
          accessToken,
          settings.spreadsheetId,
          aiResponse.data.columnName
        );

        // Добавляем кастомное поле в настройки пользователя
        const customFields = settings.customFields || [];
        const fieldType = aiResponse.data.columnType || "text";
        if (!customFields.some(f => f.name === aiResponse.data.columnName)) {
          customFields.push({
            name: aiResponse.data.columnName,
            type: fieldType as "text" | "number" | "date",
          });
          await userSettingsStorage.updateCustomFields(userId, customFields);
        }

        res.json({
          success: true,
          message: `Колонка "${aiResponse.data.columnName}" добавлена в таблицу`,
        });
      } else if (aiResponse.action === "delete_column" && aiResponse.data) {
        const { deleteColumnFromSheet } = await import("./google-oauth");
        await deleteColumnFromSheet(
          accessToken,
          settings.spreadsheetId,
          aiResponse.data.columnName
        );

        // Удаляем из кастомных полей, если есть
        const customFields = settings.customFields || [];
        const updatedFields = customFields.filter(f => f.name !== aiResponse.data.columnName);
        if (updatedFields.length !== customFields.length) {
          await userSettingsStorage.updateCustomFields(userId, updatedFields);
        }

        res.json({
          success: true,
          message: `Колонка "${aiResponse.data.columnName}" удалена из таблицы`,
        });
      } else if (aiResponse.action === "query") {
        res.json({
          success: true,
          message: `Запрос обработан: ${aiResponse.data?.query || transcribedText}`,
        });
      } else {
        // Неизвестное действие - показываем что AI распознал
        res.json({
          success: false,
          error: `Не удалось распознать действие. AI вернул: "${aiResponse.action}". Распознанный текст: "${transcribedText}". Попробуйте переформулировать запрос.`,
        });
        console.log(`[Voice AI] Unknown action: ${aiResponse.action}`, aiResponse);
      }
    } catch (error: any) {
      if (res.headersSent) return;
      const elapsed = Date.now() - requestStartTime;
      console.error(`[Voice] ❌ Error after ${elapsed}ms:`, error);
      const result: AIProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Не удалось обработать голосовой ввод",
      };
      res.status(500).json(result);
    } finally {
      const totalTime = Date.now() - requestStartTime;
      console.log(`[Voice] ⏱️ Total request time: ${totalTime}ms`);
    }
  });

  // Process document upload (with dynamic field mapping)
  app.post("/api/process-document", upload.single("file"), async (req, res) => {
    try {
      const userId = (req.body.userId as string) || "demo-user";

      if (!req.file) {
        return res.status(400).json({ 
          success: false, 
          error: "File is required" 
        });
      }

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ 
          success: false, 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ 
          success: false, 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ error: error || "Invalid field mapping" });
      }

      // Process with AI vision
      const aiResult = await processDocumentWithAI(req.file.buffer);

      if (aiResult.documentType === "payment_receipt" && aiResult.data) {
        // Find property and update payment status
        const properties = await readPropertiesWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping
        );
        const propertyIndex = properties.findIndex(p => 
          (aiResult.data.propertyAddress && p.address.includes(aiResult.data.propertyAddress)) ||
          (aiResult.data.payer && p.tenant.includes(aiResult.data.payer))
        );

        if (propertyIndex >= 0) {
          await updatePropertyWithMapping(
            accessToken,
            settings.spreadsheetId,
            validatedMapping,
            propertyIndex,
            {
              paymentStatus: "оплачено",
              lastPaymentDate: aiResult.data.date || new Date().toISOString().split('T')[0],
            }
          );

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
        await writePropertyWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          {
            address: aiResult.data.address || "",
            tenant: aiResult.data.tenant || "",
            contractDate: aiResult.data.contractDate || new Date().toISOString().split('T')[0],
            rentAmount: aiResult.data.rentAmount || 0,
            paymentDueDate: aiResult.data.paymentDueDate || new Date().toISOString().split('T')[0],
            paymentStatus: "ожидается",
          }
        );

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
      if (res.headersSent) return;
      console.error("Error processing document:", error);
      const result: DocumentProcessingResult = {
        success: false,
        message: "",
        error: error.message || "Failed to process document",
      };
      res.status(500).json(result);
    }
  });

  // Google Sheets OAuth flow

  // Initiate OAuth flow
  app.get("/api/google-sheets/auth/:userId", (req, res) => {
    try {
      const { userId } = req.params;
      const authUrl = getAuthUrl(userId);
      res.redirect(authUrl);
    } catch (error: any) {
      console.error("Error initiating OAuth:", error);
      res.status(500).json({ error: error.message || "Failed to initiate OAuth" });
    }
  });

  // OAuth callback
  app.get("/api/google-sheets/callback", async (req, res) => {
    try {
      const { code, state: userId } = req.query;

      if (!code || !userId || typeof code !== "string" || typeof userId !== "string") {
        return res.status(400).send("Invalid OAuth callback parameters");
      }

      const tokens = await getTokensFromCode(code);

      if (!tokens.access_token) {
        return res.status(500).send("Failed to obtain access token");
      }

      // Save OAuth tokens to database
      await userSettingsStorage.updateOAuthTokens(userId, {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || undefined,
        expiry_date: tokens.expiry_date || undefined,
      });

      console.log(`[OAuth] Tokens saved for user ${userId}`);

      res.send(`
        <html>
          <head>
            <title>Успешно подключено</title>
            <style>
              body { font-family: system-ui; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f5f5f5; }
              .container { text-align: center; background: white; padding: 3rem; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
              h1 { color: #16a34a; margin: 0 0 1rem; }
              p { color: #64748b; margin: 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>✓ Google Sheets подключен</h1>
              <p>Закройте это окно и вернитесь в приложение</p>
            </div>
            <script>
              setTimeout(() => window.close(), 3000);
            </script>
          </body>
        </html>
      `);
    } catch (error: any) {
      console.error("Error in OAuth callback:", error);
      res.status(500).send(`
        <html>
          <head>
            <title>Ошибка</title>
            <style>
              body { font-family: system-ui; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f5f5f5; }
              .container { text-align: center; background: white; padding: 3rem; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
              h1 { color: #dc2626; margin: 0 0 1rem; }
              p { color: #64748b; margin: 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>✗ Ошибка подключения</h1>
              <p>${error.message || "Не удалось подключить Google Sheets"}</p>
            </div>
          </body>
        </html>
      `);
    }
  });

  // List user's spreadsheets
  app.get("/api/google-sheets/list/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const settings = await userSettingsStorage.getUserSettings(userId);

      if (!settings?.oauthTokens?.access_token) {
        console.log(`[OAuth] User ${userId} not authenticated`);
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Check if token is expired and refresh if needed
      let accessToken = settings.oauthTokens.access_token;
      if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
        if (settings.oauthTokens.refresh_token) {
          console.log(`[OAuth] Refreshing expired token for user ${userId}`);
          const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);

          accessToken = newTokens.access_token!;

          // Update stored tokens
          await userSettingsStorage.updateOAuthTokens(userId, {
            access_token: accessToken,
            refresh_token: newTokens.refresh_token || settings.oauthTokens.refresh_token,
            expiry_date: newTokens.expiry_date || undefined,
          });

          console.log(`[OAuth] Token refreshed for user ${userId}`);
        } else {
          return res.status(401).json({ error: "Token expired and no refresh token available" });
        }
      }

      const spreadsheets = await listSpreadsheets(accessToken);
      console.log(`[OAuth] Found ${spreadsheets.length} spreadsheets for user ${userId}`);
      res.json(spreadsheets);
    } catch (error: any) {
      console.error("Error listing spreadsheets:", error);
      res.status(500).json({ error: error.message || "Failed to list spreadsheets" });
    }
  });

  // Create template spreadsheet
  app.post("/api/google-sheets/create-template/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const settings = await userSettingsStorage.getUserSettings(userId);

      if (!settings?.oauthTokens?.access_token) {
        console.log(`[Template] User ${userId} not authenticated`);
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Check if token is expired and refresh if needed
      let accessToken = settings.oauthTokens.access_token;
      if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
        if (settings.oauthTokens.refresh_token) {
          console.log(`[Template] Refreshing expired token for user ${userId}`);
          const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);

          accessToken = newTokens.access_token!;

          await userSettingsStorage.updateOAuthTokens(userId, {
            access_token: accessToken,
            refresh_token: newTokens.refresh_token || settings.oauthTokens.refresh_token,
            expiry_date: newTokens.expiry_date || undefined,
          });

          console.log(`[Template] Token refreshed for user ${userId}`);
        } else {
          return res.status(401).json({ error: "Token expired and no refresh token available" });
        }
      }

      const spreadsheet = await createTemplateSpreadsheet(accessToken);
      console.log(`[Template] Created template spreadsheet ${spreadsheet.id} for user ${userId}`);

      res.json(spreadsheet);
    } catch (error: any) {
      console.error("Error creating template spreadsheet:", error);
      res.status(500).json({ error: error.message || "Failed to create template spreadsheet" });
    }
  });

  // Get spreadsheet headers
  app.get("/api/google-sheets/headers/:userId/:spreadsheetId", async (req, res) => {
    try {
      const { userId, spreadsheetId } = req.params;
      const settings = await userSettingsStorage.getUserSettings(userId);

      if (!settings?.oauthTokens?.access_token) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Check if token is expired and refresh if needed
      let accessToken = settings.oauthTokens.access_token;
      if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
        if (settings.oauthTokens.refresh_token) {
          const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);
          accessToken = newTokens.access_token!;

          await userSettingsStorage.updateOAuthTokens(userId, {
            access_token: accessToken,
            refresh_token: newTokens.refresh_token || settings.oauthTokens.refresh_token,
            expiry_date: newTokens.expiry_date || undefined,
          });
        } else {
          return res.status(401).json({ error: "Token expired and no refresh token available" });
        }
      }

      const { getSheetHeaders } = await import("./google-oauth");
      const headers = await getSheetHeaders(accessToken, spreadsheetId);

      console.log(`[Headers] Found ${headers.length} headers for spreadsheet ${spreadsheetId}`);
      res.json({ headers });
    } catch (error: any) {
      console.error("Error getting spreadsheet headers:", error);
      res.status(500).json({ error: error.message || "Failed to get spreadsheet headers" });
    }
  });

  // AI-powered field mapping suggestion
  app.post("/api/field-mapping/suggest", async (req, res) => {
    try {
      const { headers } = req.body;

      if (!Array.isArray(headers) || headers.length === 0) {
        return res.status(400).json({ error: "Headers array is required" });
      }

      const { suggestFieldMapping } = await import("./openai-client");
      const mapping = await suggestFieldMapping(headers);

      console.log(`[AI Mapping] Generated mapping for ${headers.length} headers`);
      res.json({ mapping });
    } catch (error: any) {
      console.error("Error suggesting field mapping:", error);
      res.status(500).json({ error: error.message || "Failed to suggest field mapping" });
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

  // Geocode address to coordinates
  app.get("/api/geocode", async (req, res) => {
    try {
      const { address } = req.query;

      if (!address || typeof address !== "string") {
        return res.status(400).json({ error: "Address is required" });
      }

      // Clean address: remove postal code, "Россия", region suffixes
      let cleanedAddress = address
        .replace(/,?\s*Россия\s*/gi, '') // Remove "Россия"
        .replace(/,?\s*\d{6}\s*$/gi, '') // Remove 6-digit postal code at end
        .replace(/,?\s*[А-Яа-я\s]+\s+обл\.?\s*/gi, (match) => {
          // Remove region suffixes like "Новосибирская обл."
          // But keep city names that might contain "обл"
          const parts = match.split(',');
          return parts.length > 1 ? ',' : '';
        })
        .replace(/,?\s*[А-Яа-я\s]+\s+край\s*/gi, '') // Remove "край"
        .trim();

      console.log(`[Geocode] Original: "${address}" → Cleaned: "${cleanedAddress}"`);

      // Try exact address first
      let encodedAddress = encodeURIComponent(cleanedAddress + ", Россия");
      let nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodedAddress}&limit=1&countrycodes=ru`;

      let response = await fetch(nominatimUrl, {
        headers: {
          "User-Agent": "RentalManagement/1.0"
        }
      });

      if (!response.ok) {
        throw new Error(`Nominatim API returned ${response.status}`);
      }

      let data = await response.json();

      // Fallback: try city only if exact address not found
      if (data.length === 0) {
        // Extract city name from address (usually after comma)
        const parts = address.split(',').map(p => p.trim());
        const cityGuess = parts.find(p => 
          !p.match(/^\d/) && // not starting with number
          !p.match(/^ул\.|^пр\.|^пер\.|^наб\./i) && // not street prefix
          p.length > 2
        );

        if (cityGuess) {
          console.log(`[Geocode] Exact address not found, trying city: ${cityGuess}`);
          encodedAddress = encodeURIComponent(cityGuess + ", Россия");
          nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodedAddress}&limit=1&countrycodes=ru`;

          response = await fetch(nominatimUrl, {
            headers: {
              "User-Agent": "RentalManagement/1.0"
            }
          });

          if (response.ok) {
            data = await response.json();
          }
        }
      }

      if (data.length === 0) {
        return res.status(404).json({ 
          error: "Адрес не найден. Попробуйте указать адрес в формате: ул. Название, номер дома, Город",
          address 
        });
      }

      const result = data[0];
      res.json({
        address,
        lat: parseFloat(result.lat),
        lon: parseFloat(result.lon),
        display_name: result.display_name
      });
    } catch (error: any) {
      console.error("Geocoding error:", error);
      res.status(500).json({ error: error.message || "Failed to geocode address" });
    }
  });

  // Get user settings (for frontend to read customFields)
  app.get("/api/user-settings", async (req, res) => {
    try {
      const userId = "default_user";
      const settings = await userSettingsStorage.getUserSettings(userId);

      if (!settings) {
        return res.json({
          userId,
          customFields: [],
          spreadsheetId: null,
          fieldMapping: null,
        });
      }

      res.json({
        userId: settings.userId,
        customFields: settings.customFields || [],
        spreadsheetId: settings.spreadsheetId,
        fieldMapping: settings.fieldMapping,
      });
    } catch (error: any) {
      console.error("Error getting user settings:", error);
      res.status(500).json({ error: error.message || "Failed to get user settings" });
    }
  });

  // Update custom fields
  app.post("/api/custom-fields/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const { customFields } = req.body;

      if (!Array.isArray(customFields)) {
        return res.status(400).json({ error: "customFields должен быть массивом" });
      }

      // Validate custom fields structure
      for (const field of customFields) {
        if (!field.name || typeof field.name !== "string") {
          return res.status(400).json({ error: "Каждое поле должно иметь название" });
        }
        if (!field.type || !["text", "number", "date"].includes(field.type)) {
          return res.status(400).json({ error: "Недопустимый тип поля" });
        }
      }

      await userSettingsStorage.updateCustomFields(userId, customFields);

      res.json({ success: true, customFields });
    } catch (error: any) {
      console.error("Error updating custom fields:", error);
      res.status(500).json({ error: error.message || "Failed to update custom fields" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}