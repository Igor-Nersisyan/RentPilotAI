import type { Express } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
// Legacy static-column sheet functions (deprecated - use google-oauth.ts functions instead)
import { 
  processTextWithAI, 
  processDocumentWithAI
} from "./openai-client";
import { transcribeAudio } from "./assemblyai-client";
import { userSettingsStorage, appSettingsStorage } from "./storage";
import {
  listSpreadsheets,
  refreshAccessToken,
  getSheetHeaders,
  readPropertiesWithMapping,
  writePropertyWithMapping,
  updatePropertyWithMapping,
  deletePropertyWithMapping,
  createTemplateSpreadsheet,
  renameColumnInSheet,
  type SheetProperty,
} from "./google-oauth";
import { google } from 'googleapis';
import { getUncachableGoogleSheetClient, getUncachableDriveClient } from "./google-sheets";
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
import { findCanonicalField, CANONICAL_FIELDS } from "@shared/columnResolver";

const upload = multer({ storage: multer.memoryStorage() });

// Renamed local storage to `storage` to avoid conflict with imported `userSettingsStorage`
const storage = userSettingsStorage;

function convertSheetPropertyToProperty(sheetProp: SheetProperty): Property {
  let paymentStatus: "paid" | "pending" | "overdue" = "pending";
  let daysOverdue = 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Check if payment was made in CURRENT month
  if (sheetProp.lastPaymentDate) {
    const lastPayment = new Date(sheetProp.lastPaymentDate);
    lastPayment.setHours(0, 0, 0, 0);

    // Compare year and month
    if (
      lastPayment.getFullYear() === today.getFullYear() &&
      lastPayment.getMonth() === today.getMonth()
    ) {
      // Payment made this month → PAID
      paymentStatus = "paid";
    } else {
      // Payment was made in previous month, check due date
      if (sheetProp.paymentDueDate) {
        const paymentDue = new Date(sheetProp.paymentDueDate);
        paymentDue.setHours(0, 0, 0, 0);

        const diffTime = today.getTime() - paymentDue.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays > 0) {
          paymentStatus = "overdue";
          daysOverdue = diffDays;
        } else {
          paymentStatus = "pending";
        }
      } else {
        paymentStatus = "pending";
      }
    }
  } else {
    // No last payment, check if due date passed
    if (sheetProp.paymentDueDate) {
      const paymentDue = new Date(sheetProp.paymentDueDate);
      paymentDue.setHours(0, 0, 0, 0);

      const diffTime = today.getTime() - paymentDue.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays > 0) {
        paymentStatus = "overdue";
        daysOverdue = diffDays;
      } else {
        paymentStatus = "pending";
      }
    }
  }

  return {
    id: sheetProp.id,
    address: sheetProp.address,
    tenant: sheetProp.tenant || "",
    contractDate: sheetProp.contractDate || "",
    rentAmount: sheetProp.rentAmount || 0,
    paymentDueDate: sheetProp.paymentDueDate || "",
    paymentStatus,
    daysOverdue: daysOverdue > 0 ? daysOverdue : undefined,
    lastPaymentDate: sheetProp.lastPaymentDate,
    notes: sheetProp.notes,
    customFields: sheetProp.customFields,
  };
}

/**
 * Required canonical fields for proper system operation
 * Note: Only "address" is truly required - all other fields are optional
 * The system now supports flexible schemas with any custom fields
 */
const REQUIRED_FIELDS = ["address"];

/**
 * Validates that fieldMapping contains at least the address field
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
 * AUTO-MIGRATE legacy columns with "custom_" prefix to remove the prefix
 * This fixes the mismatch between old UI-created columns and new code expectations
 */
async function migrateLegacyColumns(
  userId: string,
  accessToken: string,
  spreadsheetId: string,
  currentMapping: Record<string, string>
): Promise<Record<string, string>> {
  try {
    const headers = await getSheetHeaders(accessToken, spreadsheetId);
    let mappingUpdated = false;
    const updatedMapping = { ...currentMapping };

    // Check for columns with "custom_" prefix and migrate them
    for (const header of headers) {
      if (header.startsWith("custom_")) {
        const newHeaderName = header.replace(/^custom_/, "");
        console.log(`[Migration] Renaming "${header}" → "${newHeaderName}"`);
        
        try {
          await renameColumnInSheet(accessToken, spreadsheetId, header, newHeaderName);
          
          // Update field mapping
          if (currentMapping[header]) {
            delete updatedMapping[header];
            updatedMapping[newHeaderName] = newHeaderName;
            mappingUpdated = true;
            console.log(`[Migration] Updated field mapping: "${header}" → "${newHeaderName}"`);
          }
        } catch (error: any) {
          console.warn(`[Migration] Failed to rename column "${header}":`, error.message);
        }
      }
    }

    // Save updated mapping if any columns were renamed
    if (mappingUpdated) {
      await storage.updateFieldMapping(userId, updatedMapping);
      console.log(`[Migration] Field mapping updated in storage`);
      return updatedMapping;
    }

    return currentMapping;
  } catch (error: any) {
    console.warn(`[Migration] Auto-migration failed:`, error.message);
    return currentMapping;
  }
}

/**
 * AUTO-DETECT field mapping from sheet headers
 * Tries to match sheet headers to standard fields (address, tenant, rentAmount, etc.)
 * Includes ALL non-standard fields as custom fields
 * Uses findCanonicalField from columnResolver for consistency
 */
function detectFieldMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedCanonicalFields = new Set<string>();
  const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);
  
  // First pass: try to match each header to a canonical field
  for (const header of headers) {
    // Skip ID columns
    if (header.toLowerCase() === 'id' || header.toLowerCase() === 'айди') continue;
    
    // Try to find a canonical field match using the canonical field resolver
    const canonicalField = findCanonicalField(header);
    
    if (canonicalField && !usedCanonicalFields.has(canonicalField.canonical)) {
      // Found a match with standard field that's not yet used
      mapping[header] = canonicalField.canonical;
      usedCanonicalFields.add(canonicalField.canonical);
      console.log(`[FieldMapping] Matched "${header}" → ${canonicalField.canonical} (via findCanonicalField)`);
    }
  }
  
  // Second pass: add ALL non-standard fields as custom fields
  // This includes both old custom_ prefixed fields AND new additional columns
  for (const header of headers) {
    // Skip if already mapped or if it's ID
    if (mapping[header] || header.toLowerCase() === 'id' || header.toLowerCase() === 'айди') continue;
    
    // Check if this is a standard field name
    const isStandardFieldName = STANDARD_FIELDS.has(header);
    
    // If it's not already a standard mapping and not a standard name, treat as custom
    if (!isStandardFieldName) {
      mapping[header] = header; // Map to itself (custom field)
      console.log(`[FieldMapping] Added custom field "${header}" → ${header}`);
    }
  }
  
  // Ensure address field is mapped (required)
  if (!Object.values(mapping).includes('address')) {
    // Try to map first non-ID column to address as fallback
    for (const header of headers) {
      if (header.toLowerCase() !== 'id' && header.toLowerCase() !== 'айди' && !mapping[header]) {
        mapping[header] = 'address';
        console.log(`[FieldMapping] Mapped "${header}" → address (fallback for required field)`);
        break;
      }
    }
  }
  
  console.log(`[FieldMapping] Auto-detected mapping:`, mapping);
  return mapping;
}

/**
 * Helper function to get user settings with token refresh
 * Normalizes empty fieldMapping to null for consistent validation
 */
async function getUserSettingsWithToken(userId: string) {
  const settings = await storage.getUserSettings(userId); // Use `storage` alias

  if (!settings?.oauthTokens?.access_token) {
    return null;
  }

  // Check if token is expired and refresh if needed
  let accessToken = settings.oauthTokens.access_token;
  if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
    if (settings.oauthTokens.refresh_token) {
      console.log(`[OAuth] Refreshing expired token for user ${userId}`);
      const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);

      await storage.updateOAuthTokens(userId, { // Use `storage` alias
        access_token: newTokens.access_token!,
        refresh_token: newTokens.refresh_token ?? undefined,
        expiry_date: newTokens.expiry_date ?? undefined,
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

// Helper function to read properties from sheet using mapping
async function readPropertiesFromSheet(spreadsheetId: string, fieldMapping: Record<string, string> | undefined, userId: string) {
  const validatedMapping = getValidatedFieldMapping(fieldMapping);
  if (!validatedMapping) {
    const error = validateFieldMapping(fieldMapping);
    throw new Error(error || "Invalid field mapping");
  }
  const userSettings = await getUserSettingsWithToken(userId);
  if (!userSettings) throw new Error("User settings not found");
  const { accessToken } = userSettings;

  return readPropertiesWithMapping(accessToken, spreadsheetId, validatedMapping);
}


// Helper function to update property in sheet using mapping
async function updatePropertyInSheet(
  propertyIndex: number,
  data: Partial<Property>,
  spreadsheetId: string,
  fieldMapping: Record<string, string> | undefined,
  userId: string
) {
  const validatedMapping = getValidatedFieldMapping(fieldMapping);
  if (!validatedMapping) {
    const error = validateFieldMapping(fieldMapping);
    throw new Error(error || "Invalid field mapping");
  }
  const userSettings = await getUserSettingsWithToken(userId);
  if (!userSettings) throw new Error("User settings not found");
  const { accessToken } = userSettings;

  await updatePropertyWithMapping(
    accessToken,
    spreadsheetId,
    validatedMapping,
    propertyIndex,
    data
  );
}


export async function registerRoutes(app: Express): Promise<Server> {

  // Delete property
  app.delete("/api/properties/:propertyId", async (req, res) => {
    try {
      const { propertyId } = req.params;
      const userId = req.session.userId || "demo-user";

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

  // Clear all properties (delete all data rows, keeping headers)
  app.post("/api/properties/clear-all", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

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

      // Get Google Sheets client to delete rows
      const { getSheetsClient } = await import("./google-oauth");
      const sheets = await getSheetsClient(accessToken);

      // Get spreadsheet metadata to find sheet ID
      const metadata = await sheets.spreadsheets.get({
        spreadsheetId: settings.spreadsheetId,
      });

      const sheetId = metadata.data.sheets?.[0]?.properties?.sheetId;

      if (sheetId === undefined) {
        throw new Error("Не удалось найти лист в таблице");
      }

      // Get current data to find how many rows to delete
      const dataResponse = await sheets.spreadsheets.values.get({
        spreadsheetId: settings.spreadsheetId,
        range: "A:A",
      });

      const totalRows = dataResponse.data.values?.length || 0;
      
      if (totalRows <= 1) {
        // Only header row exists
        return res.json({ success: true, message: "Таблица уже пуста", deletedCount: 0 });
      }

      const rowsToDelete = totalRows - 1; // Exclude header row

      // Delete all data rows (from row 2 to end)
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: settings.spreadsheetId,
        requestBody: {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId: sheetId,
                  dimension: "ROWS",
                  startIndex: 1, // Start after header (row 1 is index 0)
                  endIndex: totalRows, // Delete all rows after header
                },
              },
            },
          ],
        },
      });

      // Clear cache for this spreadsheet
      const { clearCacheForSpreadsheet } = await import("./google-oauth");
      clearCacheForSpreadsheet(settings.spreadsheetId);

      res.json({ 
        success: true, 
        message: `Удалено ${rowsToDelete} объектов`, 
        deletedCount: rowsToDelete 
      });
    } catch (error: any) {
      if (res.headersSent) return;
      console.error("Error clearing properties:", error);
      res.status(500).json({ error: error.message || "Failed to clear properties" });
    }
  });

  // Get all properties (with dynamic field mapping)
  app.get("/api/properties", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

      console.log(`[Properties] Fetching properties for user ${userId}`);

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        console.log(`[Properties] No user settings found for ${userId}`);
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        console.log(`[Properties] No spreadsheet selected for ${userId}`);
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      console.log(`[Properties] Using spreadsheet: ${settings.spreadsheetId}`);
      console.log(`[Properties] Field mapping:`, settings.fieldMapping);

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        console.log(`[Properties] Field mapping validation failed:`, error);
        return res.status(400).json({ 
          error: error || "Настройте соответствие полей в настройках приложения" 
        });
      }

      // AUTO-MIGRATE legacy columns with "custom_" prefix
      const migratedMapping = await migrateLegacyColumns(
        userId,
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );

      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        migratedMapping
      );

      console.log(`[Properties] Found ${sheetProperties.length} properties`);

      // Convert and recalculate statuses based on current date
      const properties = sheetProperties.map(async (prop, index) => {
        const converted = convertSheetPropertyToProperty(prop);
        
        // If status changed (auto-recalculated), update it in Google Sheets
        if (converted.paymentStatus !== prop.paymentStatus) {
          try {
            await updatePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              validatedMapping,
              index,
              { paymentStatus: converted.paymentStatus }
            );
            console.log(`[Properties] Auto-updated status for property ${converted.id}: ${prop.paymentStatus} → ${converted.paymentStatus}`);
          } catch (error) {
            console.error(`[Properties] Error auto-updating status for property ${converted.id}:`, error);
          }
        }
        
        return converted;
      });

      const resolvedProperties = await Promise.all(properties);
      res.json(resolvedProperties);
    } catch (error: any) {
      console.error("[Properties] Error fetching properties:", error);
      console.error("[Properties] Error stack:", error.stack);

      // Provide more specific error messages
      let errorMessage = "Не удалось загрузить объекты";
      if (error.message?.includes("Unable to parse range")) {
        errorMessage = "Ошибка чтения данных из таблицы. Проверьте формат таблицы и настройки полей.";
      } else if (error.message?.includes("not found")) {
        errorMessage = "Таблица не найдена. Проверьте доступ к Google Sheets.";
      } else if (error.message?.includes("permission")) {
        errorMessage = "Нет доступа к таблице. Переподключите Google Sheets.";
      }

      res.status(500).json({ 
        error: errorMessage,
        details: error.message
      });
    }
  });

  // Create new property (with dynamic field mapping)
  app.post("/api/properties", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const propertyData = req.body;

      console.log(`[Properties] Creating property for user ${userId}`);
      console.log(`[Properties] Property data:`, propertyData);

      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        console.log(`[Properties] No user settings found for ${userId}`);
        return res.status(401).json({ 
          error: "Пожалуйста, подключите Google Sheets через настройки" 
        });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        console.log(`[Properties] No spreadsheet selected for ${userId}`);
        return res.status(400).json({ 
          error: "Таблица не выбрана. Выберите таблицу в настройках" 
        });
      }

      console.log(`[Properties] Using spreadsheet: ${settings.spreadsheetId}`);

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        console.log(`[Properties] Field mapping validation failed:`, error);
        return res.status(400).json({ 
          error: error || "Настройте соответствие полей в настройках приложения" 
        });
      }

      // Convert Property to SheetProperty format (without id)
      const sheetProperty: Omit<SheetProperty, "id"> = {
        address: propertyData.address || "",
        tenant: propertyData.tenant || "",
        contractDate: propertyData.contractDate || "",
        rentAmount: propertyData.rentAmount || 0,
        paymentDueDate: propertyData.paymentDueDate || "",
        paymentStatus: propertyData.paymentStatus || "pending",
        lastPaymentDate: propertyData.lastPaymentDate,
        notes: propertyData.notes,
        customFields: propertyData.customFields,
      };

      // Write to Google Sheets
      await writePropertyWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping,
        sheetProperty
      );

      console.log(`[Properties] Property created successfully`);

      res.json({ success: true, message: "Объект создан" });
    } catch (error: any) {
      console.error("[Properties] Error creating property:", error);
      console.error("[Properties] Error stack:", error.stack);

      res.status(500).json({ 
        error: "Не удалось создать объект",
        details: error.message
      });
    }
  });

  // Update property
  app.put("/api/properties/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId || "demo-user";

      console.log(`[Properties] Updating property ${id} for user ${userId}`);

      const userSettings = await getUserSettingsWithToken(userId);
      if (!userSettings) {
        return res.status(401).json({ error: "Google Sheets не подключен" });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ error: "Таблица не выбрана" });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        return res.status(400).json({ error: "Invalid field mapping" });
      }

      console.log(`[Properties] Using spreadsheet: ${settings.spreadsheetId}`);

      // Read current properties to find index
      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
      
      const propertyIndex = sheetProperties.findIndex(p => p.id === id);

      if (propertyIndex === -1) {
        return res.status(404).json({ error: "Объект не найден" });
      }

      console.log(`[Properties] Found property at index ${propertyIndex}, updating...`);

      // Update in Google Sheets
      await updatePropertyWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping,
        propertyIndex,
        req.body
      );

      console.log(`[Properties] Property updated successfully`);

      res.json({ success: true, message: "Объект обновлен" });
    } catch (error: any) {
      console.error("[Properties] Error updating property:", error);
      res.status(500).json({ error: error.message || "Не удалось обновить объект" });
    }
  });

  // Patch property (for partial updates like marking as paid)
  app.patch("/api/properties/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId || "demo-user";

      console.log(`[Properties] Patching property ${id} for user ${userId}`);

      const userSettings = await getUserSettingsWithToken(userId);
      if (!userSettings) {
        return res.status(401).json({ error: "Google Sheets не подключен" });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ error: "Таблица не выбрана" });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        return res.status(400).json({ error: "Invalid field mapping" });
      }

      // Read current properties to find index
      const sheetProperties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );
      
      const propertyIndex = sheetProperties.findIndex((p: any) => p.id === id);
      if (propertyIndex === -1) {
        return res.status(404).json({ error: "Объект не найден" });
      }

      // Extract data and convert to sheet format
      const updateData: any = {};
      
      if (req.body.paymentStatus) {
        updateData.paymentStatus = req.body.paymentStatus === "paid" ? "оплачено" : req.body.paymentStatus;
      }
      if (req.body.lastPaymentDate) {
        updateData.lastPaymentDate = req.body.lastPaymentDate;
      }
      if (req.body.address !== undefined) updateData.address = req.body.address;
      if (req.body.tenant !== undefined) updateData.tenant = req.body.tenant;
      if (req.body.contractDate !== undefined) updateData.contractDate = req.body.contractDate;
      if (req.body.rentAmount !== undefined) updateData.rentAmount = req.body.rentAmount;
      if (req.body.paymentDueDate !== undefined) updateData.paymentDueDate = req.body.paymentDueDate;
      if (req.body.notes !== undefined) updateData.notes = req.body.notes;
      if (req.body.customFields) updateData.customFields = req.body.customFields;

      console.log(`[Properties] Updating with data:`, updateData);

      // Update in Google Sheets
      await updatePropertyWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping,
        propertyIndex,
        updateData
      );

      console.log(`[Properties] Property patched successfully`);

      res.json({ success: true, message: "Объект обновлен" });
    } catch (error: any) {
      console.error("[Properties] Error patching property:", error);
      res.status(500).json({ error: error.message || "Не удалось обновить объект" });
    }
  });

  // Get dashboard statistics (with dynamic field mapping)
  app.get("/api/dashboard-stats", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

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

      const paidCount = properties.filter(p => p.paymentStatus === "paid").length;
      const overdueCount = properties.filter(p => p.paymentStatus === "overdue").length;
      const pendingCount = properties.filter(p => p.paymentStatus === "pending").length;

      const stats: DashboardStats = {
        totalProperties: properties.length,
        totalRevenue: properties.reduce((sum, p) => sum + p.rentAmount, 0),
        occupancyRate: properties.length > 0 ? 100 : 0,
        pendingPayments: properties.filter(p => p.paymentStatus !== "paid").length,
        paidCount,
        pendingCount,
        overdueCount,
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
      const userId = req.session.userId || "demo-user";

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
        // Only process payment due events if paymentDueDate exists and is valid
        if (property.paymentDueDate) {
          const paymentDue = new Date(property.paymentDueDate);
          if (!isNaN(paymentDue.getTime()) && paymentDue >= today && paymentDue <= thirtyDaysFromNow && property.paymentStatus !== "paid") {
            events.push({
              id: `payment-${property.id}`,
              propertyAddress: property.address,
              eventType: "payment_due",
              date: property.paymentDueDate,
              description: `Платеж ${property.rentAmount.toLocaleString()} ₽ от ${property.tenant}`,
            });
          }
        }

        // Only process contract renewal events if contractDate exists and is valid
        if (property.contractDate) {
          const contractDate = new Date(property.contractDate);
          if (!isNaN(contractDate.getTime())) {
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
          }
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
      const userId = req.session.userId || "demo-user";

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

  // Helper: Build field types mapping for AI context (DRY principle)
  const buildFieldTypesMapping = (currentSettings: any): Record<string, string> => {
    const fieldTypesMapping = currentSettings.fieldTypesMapping || {};
    const customFields = currentSettings.customFields || [];
    const allFieldTypes: Record<string, string> = {};
    
    // Add custom field types
    customFields.forEach((field: any) => {
      allFieldTypes[field.name] = field.type;
    });
    
    // Add types from fieldTypesMapping
    Object.entries(fieldTypesMapping).forEach(([field, type]: [string, any]) => {
      allFieldTypes[field] = type;
    });
    
    // Standard fields that always exist
    allFieldTypes['address'] = 'text';
    allFieldTypes['tenant'] = 'text';
    allFieldTypes['contractDate'] = 'date';
    allFieldTypes['rentAmount'] = 'money';
    allFieldTypes['paymentDueDate'] = 'date';
    allFieldTypes['paymentStatus'] = 'text';
    allFieldTypes['lastPaymentDate'] = 'date';
    
    return allFieldTypes;
  };

  // Unified AI action processing function (used by both text and voice)
  const processAIActions = async (
    aiResult: any,
    accessToken: string,
    spreadsheetId: string,
    validatedMapping: Record<string, string>,
    userId: string,
    properties: any[],
    message: string = ""
  ): Promise<{ success: boolean; message?: string; error?: string }> => {
    // Get settings once for all actions
    let settings = await storage.getUserSettings(userId); // Use `storage` alias
    if (!settings) {
      return {
        success: false,
        error: "Настройки пользователя не найдены",
      };
    }

    // Unified action processing function
    const processAction = async (action: any): Promise<string> => {
        if (action.action === "add_column" && action.data) {
          const { addColumnToSheet, getSheetHeaders } = await import("./google-oauth");

          // Check if column already exists
          const existingHeaders = await getSheetHeaders(accessToken, spreadsheetId);
          const columnExists = existingHeaders.includes(action.data.columnName);

          if (!columnExists) {
            await addColumnToSheet(
              accessToken,
              spreadsheetId,
              action.data.columnName
            );
          }

          // Add to custom fields
          const customFields = settings.customFields || [];
          const fieldType = action.data.columnType || "text";

          // Check if it's already in customFields (NEW addition vs existing)
          const alreadyInCustomFields = customFields.some(f => f.name === action.data.columnName);
          
          if (!alreadyInCustomFields) {
            customFields.push({
              name: action.data.columnName,
              type: fieldType as "text" | "number" | "date" | "money",
            });

            await storage.updateUserSettings(userId, { // Use `storage` alias
              customFields,
            });
          }

          // ВАЖНО: Сохранить тип колонки в fieldTypesMapping для persistence
          const currentFieldTypesMapping = settings.fieldTypesMapping || {};
          currentFieldTypesMapping[action.data.columnName] = fieldType;
          await storage.updateFieldTypeMapping(userId, currentFieldTypesMapping);

          // Update fieldMapping to include the new column (no prefix)
          const updatedMapping = { ...validatedMapping };
          updatedMapping[action.data.columnName] = action.data.columnName;
          await storage.updateFieldMapping(userId, updatedMapping); // Use `storage` alias

          // Re-fetch settings for subsequent actions (CRITICAL for batch operations)
          // This ensures next actions see the new column type
          const updatedSettings = await storage.getUserSettings(userId); // Use `storage` alias
          if (updatedSettings) {
            // Update outer settings reference so next actions see new types
            Object.assign(settings, updatedSettings);
            // Also update validatedMapping
            if (updatedSettings?.fieldMapping) {
              Object.assign(validatedMapping, updatedSettings.fieldMapping);
            }
          }

          return alreadyInCustomFields 
            ? `Колонка "${action.data.columnName}" уже существует в списке, тип обновлён на: ${fieldType}`
            : `Колонка "${action.data.columnName}" успешно добавлена в таблицу (тип: ${fieldType})`;
        }

        if (action.action === "update_column" && action.data) {
          const { columnName, values } = action.data;

          // Get current headers to find column index
          const { getSheetHeaders, getSheetsClient } = await import("./google-oauth");
          const headers = await getSheetHeaders(accessToken, spreadsheetId);
          const columnIndex = headers.indexOf(columnName);

          if (columnIndex === -1) {
            throw new Error(`Колонка "${columnName}" не найдена в таблице`);
          }

          // Get current number of rows (excluding header)
          const currentProperties = await readPropertiesWithMapping(
            accessToken,
            spreadsheetId,
            validatedMapping
          );

          const numRows = currentProperties.length;

          // Update column values
          const sheets = await getSheetsClient(accessToken);
          const columnLetter = String.fromCharCode(65 + columnIndex);

          // Prepare values array to match number of rows
          let updateValues: any[][];
          if (values.length === 1) {
            // If single value provided, fill all rows
            updateValues = Array(numRows).fill([values[0]]);
          } else {
            // If array provided, use those values
            updateValues = values.slice(0, numRows).map((v: any) => [v]);
            // Pad with empty values if needed
            while (updateValues.length < numRows) {
              updateValues.push(['']);
            }
          }

          await sheets.spreadsheets.values.update({
            spreadsheetId: spreadsheetId,
            range: `${columnLetter}2:${columnLetter}${numRows + 1}`,
            valueInputOption: 'RAW',
            requestBody: {
              values: updateValues,
            },
          });

          return `Колонка "${columnName}" успешно заполнена значениями`;
        }

        if (action.action === "batch_update_field" && action.data) {
          const currentProperties = await readPropertiesWithMapping(
            accessToken,
            settings.spreadsheetId!,
            validatedMapping
          );

          for (let i = 0; i < currentProperties.length; i++) {
            const updateData: any = {};
            updateData[action.data.field] = action.data.value;
            await updatePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              validatedMapping,
              i,
              updateData
            );
          }
          return `Поле "${action.data.field}" обновлено для всех объектов: ${action.data.value}`;
        }

        if (action.action === "batch_add_property" && action.entries && Array.isArray(action.entries)) {
        let addedCount = 0;
          for (const entry of action.entries) {
            // Extract custom fields (any top-level fields that are not standard)
            const standardFields = ['address', 'tenant', 'contractDate', 'rentAmount', 'paymentDueDate', 'paymentStatus', 'lastPaymentDate', 'notes', 'customFields'];
            const customFieldsObj: Record<string, any> = {};
            
            Object.entries(entry).forEach(([key, value]) => {
              if (!standardFields.includes(key) && value !== null && value !== undefined && value !== "") {
                customFieldsObj[key] = value;
              }
            });

            const propertyData: any = {
              address: entry.address || "",
              tenant: entry.tenant || "",
              contractDate: entry.contractDate || new Date().toISOString().split('T')[0],
              rentAmount: entry.rentAmount || 0,
              paymentDueDate: entry.paymentDueDate || new Date().toISOString().split('T')[0],
              paymentStatus: entry.paymentStatus || "ожидается",
              lastPaymentDate: entry.lastPaymentDate,
              notes: entry.notes,
            };

            // Add custom fields if any found, or if explicitly provided
            if (entry.customFields && Object.keys(entry.customFields).length > 0) {
              propertyData.customFields = entry.customFields;
            } else if (Object.keys(customFieldsObj).length > 0) {
              propertyData.customFields = customFieldsObj;
              console.log(`[Batch Add] Detected custom fields in entry:`, customFieldsObj);
            }

            await writePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              validatedMapping,
              propertyData
            );
            addedCount++;
          }
          return `Добавлено объектов: ${addedCount}`;
        }

        if (action.action === "add_property" && action.data) {
          // Extract custom fields (any top-level fields that are not standard)
          const standardFields = ['address', 'tenant', 'contractDate', 'rentAmount', 'paymentDueDate', 'paymentStatus', 'lastPaymentDate', 'notes', 'customFields'];
          const customFieldsObj: Record<string, any> = {};
          
          Object.entries(action.data).forEach(([key, value]) => {
            if (!standardFields.includes(key) && value !== null && value !== undefined && value !== "") {
              customFieldsObj[key] = value;
            }
          });

          const propertyData: any = {
            address: action.data.address || "",
            tenant: action.data.tenant || "",
            contractDate: action.data.contractDate || new Date().toISOString().split('T')[0],
            rentAmount: action.data.rentAmount || 0,
            paymentDueDate: action.data.paymentDueDate || new Date().toISOString().split('T')[0],
            paymentStatus: action.data.paymentStatus || "ожидается",
            lastPaymentDate: action.data.lastPaymentDate,
            notes: action.data.notes,
          };

          // Add custom fields if any found, or if explicitly provided
          if (action.data.customFields && Object.keys(action.data.customFields).length > 0) {
            propertyData.customFields = action.data.customFields;
          } else if (Object.keys(customFieldsObj).length > 0) {
            propertyData.customFields = customFieldsObj;
            console.log(`[Add Property] Detected custom fields:`, customFieldsObj);
          }

          await writePropertyWithMapping(
            accessToken,
            settings.spreadsheetId!,
            validatedMapping,
            propertyData
          );
          return `Добавлен новый объект: ${action.data.address}`;
        }

        if (action.action === "update_payment" && action.data) {
        const normalizeStr = (s: string) => s.toLowerCase().replace(/[ёе]/g, 'е').trim();
          
          const calculateSimilarity = (s1: string, s2: string): number => {
            const n1 = normalizeStr(s1);
            const n2 = normalizeStr(s2);
            if (n1 === n2) return 1;
            
            const lastName1 = n1.split(/\s+/)[0];
            const lastName2 = n2.split(/\s+/)[0];
            if (lastName1 === lastName2) return 0.95;
            
            if (n1.includes(n2) || n2.includes(n1)) return 0.8;
            
            const words1 = n1.split(/\s+/).filter(w => w.length > 2);
            const words2 = n2.split(/\s+/).filter(w => w.length > 2);
            const matching = words1.filter(w => words2.some(w2 => w.includes(w2) || w2.includes(w))).length;
            return matching > 0 ? matching / Math.max(words1.length, words2.length) : 0;
          };

        const findProperty = (searchTenant?: string, searchAddress?: string) => {
            if (!searchTenant && !searchAddress) return -1;

            let bestScore = 0;
            let bestIndex = -1;

            properties.forEach((p, index) => {
              let score = 0;

              if (searchTenant) {
                score = Math.max(score, calculateSimilarity(p.tenant, searchTenant));
              }
              if (searchAddress) {
                score = Math.max(score, calculateSimilarity(p.address, searchAddress));
              }
              
              if (searchTenant && searchAddress) {
                const tenantSim = calculateSimilarity(p.tenant, searchTenant);
                const addressSim = calculateSimilarity(p.address, searchAddress);
                score = tenantSim * 0.7 + addressSim * 0.3;
              }

              if (score > bestScore) {
                bestScore = score;
                bestIndex = index;
              }
            });

            return bestScore > 0.6 ? bestIndex : -1;
          };

          const propertyIndex = findProperty(action.data.tenant, action.data.address);

          if (propertyIndex >= 0) {
            const property = properties[propertyIndex];
            const paymentDate = action.data.paymentDate || new Date().toISOString().split('T')[0];

            await updatePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              validatedMapping,
              propertyIndex,
              {
                paymentStatus: action.data.paymentStatus || "оплачено",
                lastPaymentDate: paymentDate,
              }
            );
            return `Обновлен статус оплаты для ${property.address} (${property.tenant}). Дата оплаты: ${paymentDate}`;
          } else {
            const tenantsList = properties.map(p => `${p.tenant} (${p.address})`).join(', ');
            throw new Error(`Объект не найден. Искали: ${action.data.tenant || 'не указано'}. Доступные: ${tenantsList}`);
          }
        }

        if (action.action === "update_field" && action.data) {
          const normalizeStr = (s: string) => s.toLowerCase().replace(/[ёе]/g, 'е').trim();
          
          const calculateSimilarity = (s1: string, s2: string): number => {
            const n1 = normalizeStr(s1);
            const n2 = normalizeStr(s2);
            if (n1 === n2) return 1; // Exact match
            
            // Extract last name (before space)
            const lastName1 = n1.split(/\s+/)[0];
            const lastName2 = n2.split(/\s+/)[0];
            if (lastName1 === lastName2) return 0.95; // Last name match
            
            if (n1.includes(n2) || n2.includes(n1)) return 0.8; // Substring match
            
            // Check if all significant words match (ignoring order)
            const words1 = n1.split(/\s+/).filter(w => w.length > 2);
            const words2 = n2.split(/\s+/).filter(w => w.length > 2);
            const matching = words1.filter(w => words2.some(w2 => w.includes(w2) || w2.includes(w))).length;
            return matching > 0 ? matching / Math.max(words1.length, words2.length) : 0;
          };

          const findProperty = (searchTenant?: string, searchAddress?: string) => {
            if (!searchTenant && !searchAddress) return -1;

            // Score all properties
            let bestIndex = -1;
            let bestScore = 0;

            properties.forEach((p, idx) => {
              let score = 0;
              
              if (searchTenant) {
                score = Math.max(score, calculateSimilarity(p.tenant, searchTenant));
              }
              if (searchAddress) {
                score = Math.max(score, calculateSimilarity(p.address, searchAddress));
              }
              
              // Prioritize exact matches (score > 0.9)
              if (searchTenant && searchAddress) {
                const tenantSim = calculateSimilarity(p.tenant, searchTenant);
                const addressSim = calculateSimilarity(p.address, searchAddress);
                score = tenantSim * 0.7 + addressSim * 0.3; // Weight tenant more
              }

              if (score > bestScore) {
                bestScore = score;
                bestIndex = idx;
              }
            });

            return bestScore > 0.6 ? bestIndex : -1; // Require at least 60% similarity
          };

          const propertyIndex = findProperty(action.data.tenant, action.data.address);

          if (propertyIndex >= 0) {
            const property = properties[propertyIndex];
            const fieldName = action.data.field;
            const newValue = action.data.value;

            // Check if this is a standard field or custom field
            const standardFields = ['address', 'tenant', 'contractDate', 'rentAmount', 'paymentDueDate', 'paymentStatus', 'lastPaymentDate', 'notes', 'id'];
            const isCustomField = !standardFields.includes(fieldName);

            const updateData: any = {};
            
            if (isCustomField) {
              // For custom fields, wrap in customFields object
              updateData.customFields = {
                [fieldName]: newValue
              };
            } else {
              // For standard fields, add directly
              updateData[fieldName] = newValue;
            }

            await updatePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              validatedMapping,
              propertyIndex,
              updateData
            );
            return `Обновлено поле "${fieldName}" для ${property.address} (${property.tenant}): ${newValue}`;
          } else {
            throw new Error(`Объект не найден. Попробуйте указать точнее.${action.data.tenant ? ` Искали: ${action.data.tenant}` : ''}${action.data.address ? ` ${action.data.address}` : ''}`);
          }
        }

        if (action.action === "batch_delete_all") {
          // Delete all properties (in reverse order to maintain indices)
          const count = properties.length;
          for (let i = count - 1; i >= 0; i--) {
            await deletePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              i
            );
          }
          return `Удалено записей: ${count}`;
        }

        if (action.action === "delete_property" && action.data) {
        const normalizeStr = (s: string) => s.toLowerCase().replace(/[ёе]/g, 'е').trim();
          
          const calculateSimilarity = (s1: string, s2: string): number => {
            const n1 = normalizeStr(s1);
            const n2 = normalizeStr(s2);
            if (n1 === n2) return 1;
            
            const lastName1 = n1.split(/\s+/)[0];
            const lastName2 = n2.split(/\s+/)[0];
            if (lastName1 === lastName2) return 0.95;
            
            if (n1.includes(n2) || n2.includes(n1)) return 0.8;
            
            const words1 = n1.split(/\s+/).filter(w => w.length > 2);
            const words2 = n2.split(/\s+/).filter(w => w.length > 2);
            const matching = words1.filter(w => words2.some(w2 => w.includes(w2) || w2.includes(w))).length;
            return matching > 0 ? matching / Math.max(words1.length, words2.length) : 0;
          };

        const findProperty = (searchTenant?: string, searchAddress?: string, searchAmount?: number) => {
            if (!searchTenant && !searchAddress && !searchAmount) return -1;

            let bestIndex = -1;
            let bestScore = 0;

            properties.forEach((p, idx) => {
              let score = 0;
              
              if (searchTenant) {
                score = Math.max(score, calculateSimilarity(p.tenant, searchTenant));
              }
              if (searchAddress) {
                score = Math.max(score, calculateSimilarity(p.address, searchAddress));
              }
              if (searchAmount && p.rentAmount === searchAmount) {
                score = Math.max(score, 1); // Exact amount match
              }
              
              if (searchTenant && searchAddress) {
                const tenantSim = calculateSimilarity(p.tenant, searchTenant);
                const addressSim = calculateSimilarity(p.address, searchAddress);
                score = tenantSim * 0.7 + addressSim * 0.3;
              }

              if (score > bestScore) {
                bestScore = score;
                bestIndex = idx;
              }
            });

            return bestScore > 0.6 ? bestIndex : -1;
          };

          const propertyIndex = findProperty(action.data.tenant, action.data.address, action.data.rentAmount);

          if (propertyIndex >= 0) {
            const deletedProperty = properties[propertyIndex];
            await deletePropertyWithMapping(
              accessToken,
              settings.spreadsheetId!,
              propertyIndex
            );
            return `Объект удалён: ${deletedProperty.address} (${deletedProperty.tenant})`;
          } else {
            throw new Error(`Объект не найден. Попробуйте указать точнее: имя арендатора или адрес.${action.data.tenant ? ` Искали: ${action.data.tenant}` : ''}${action.data.address ? ` ${action.data.address}` : ''}${action.data.rentAmount ? ` Аренда: ${action.data.rentAmount}₽` : ''}`);
          }
        }

        if (action.action === "delete_column" && action.data) {
          const { deleteColumnFromSheet } = await import("./google-oauth");
          await deleteColumnFromSheet(
            accessToken,
            spreadsheetId,
            action.data.columnName
          );

          const customFields = settings.customFields || [];
          const updatedFields = customFields.filter(f => f.name !== action.data.columnName);
          if (updatedFields.length !== customFields.length) {
            await storage.updateCustomFields(userId, updatedFields); // Use `storage` alias
          }
          return `Колонка "${action.data.columnName}" удалена из таблицы`;
        }

        if (action.action === "query") {
          // For queries, ask OpenAI to provide actual answer based on table data
          const { processQueryWithAI } = await import("./openai-client");
          const answer = await processQueryWithAI(action.data?.query || message, properties);
          return answer || `Запрос обработан: ${action.data?.query || message}`;
        }

        throw new Error(`Неизвестное действие: "${action.action}"`);
      };

    // Handle multiple actions
    if (aiResult.actions && Array.isArray(aiResult.actions)) {
      const results = [];
      let hasErrors = false;
      for (const actionItem of aiResult.actions) {
        try {
          const result = await processAction(actionItem);
          results.push(result);
        } catch (error: any) {
          hasErrors = true;
          results.push(`Ошибка: ${error.message}`);
        }
      }

      return {
        success: !hasErrors,
        message: results.join('. '),
      };
    }

    // Handle single action
    try {
      const result = await processAction(aiResult);
      return {
        success: true,
        message: result,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || "Не удалось обработать действие",
      };
    }
  };

  // Update custom field type (change format of existing field)
  app.post("/api/custom-fields/update-type", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const { fieldName, newType } = req.body;

      if (!fieldName || !newType) {
        return res.status(400).json({ 
          error: "Field name and new type are required" 
        });
      }

      if (!['text', 'number', 'date', 'money'].includes(newType)) {
        return res.status(400).json({ 
          error: "Invalid type. Must be one of: text, number, date, money" 
        });
      }

      const userSettings = await storage.getUserSettings(userId);
      if (!userSettings) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Update custom fields with new type
      const customFields = userSettings.customFields || [];
      const fieldIndex = customFields.findIndex(f => f.name === fieldName);

      if (fieldIndex === -1) {
        return res.status(404).json({ error: `Field "${fieldName}" not found` });
      }

      // Update the type
      customFields[fieldIndex].type = newType as 'text' | 'number' | 'date' | 'money';
      await storage.updateCustomFields(userId, customFields);

      // Also update field type mapping
      const fieldTypesMapping = userSettings.fieldTypesMapping || {};
      fieldTypesMapping[fieldName] = newType;
      await storage.updateFieldTypeMapping(userId, fieldTypesMapping);

      console.log(`[Custom Fields] Updated type for "${fieldName}" to "${newType}"`);
      res.json({ success: true, message: `Field type updated: ${fieldName} → ${newType}` });
    } catch (error: any) {
      console.error("Error updating custom field type:", error);
      res.status(500).json({ error: error.message || "Failed to update custom field type" });
    }
  });

  // Process text input with AI (with dynamic field mapping)
  app.post("/api/process-text", async (req, res) => {
    try {
      const { message } = req.body;
      const userId = req.session.userId || "demo-user";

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

      // Build field types mapping for AI context using helper
      const allFieldTypes = buildFieldTypesMapping(settings);

      // Process with AI (передаём всю таблицу, маппинг и информацию о типах полей)
      const aiResult = await processTextWithAI(message, validatedMapping, properties, allFieldTypes);

      console.log(`[AI Text] Received action: ${aiResult.action || 'multiple'}`, JSON.stringify(aiResult).slice(0, 200));

      // Process AI actions using unified function
      const result = await processAIActions(
        aiResult,
        accessToken,
        settings.spreadsheetId,
        validatedMapping,
        userId,
        properties,
        message
      );

      res.json(result);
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
      const userId = req.session.userId || "demo-user";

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

      // Build field types mapping for AI context using helper
      const allFieldTypes = buildFieldTypesMapping(settings);

      // 3. Обрабатываем текст через OpenAI как обычный текстовый ввод
      console.log(`[Voice] 🤖 Processing with AI...`);
      const aiResponse = await processTextWithAI(transcribedText, validatedMapping, properties, allFieldTypes);

      console.log(`[Voice AI] Received action: ${aiResponse.action || 'multiple'}`, JSON.stringify(aiResponse).slice(0, 200));

      // Process AI actions using unified function (same as text input)
      const result = await processAIActions(
        aiResponse,
        accessToken,
        settings.spreadsheetId,
        validatedMapping,
        userId,
        properties,
        transcribedText
      );

      res.json(result);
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

  // Process document upload - FULL AI CONTROL
  app.post("/api/process-document", upload.single("file"), async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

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

      // Check if file is Excel
      const isExcel = req.file.mimetype === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
                      req.file.mimetype === "application/vnd.ms-excel";
      
      // Check if file is Word
      const isWord = req.file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                     req.file.mimetype === "application/msword";

      if (isExcel) {
        // Parse Excel file
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        
        // Get first sheet
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        
        // Read header row first to ensure all columns are detected
        const headers = XLSX.utils.sheet_to_json(worksheet, { header: 1 })[0] as string[];
        const headerRow = headers.filter(h => h && h.trim().length > 0);
        
        // Convert to JSON with proper header handling
        const data = XLSX.utils.sheet_to_json(worksheet, { 
          defval: "",  // Fill missing cells with empty string
          blankrows: false
        });
        
        if (data.length === 0) {
          const result: DocumentProcessingResult = {
            success: true,
            message: "Excel файл пуст",
            extractedData: {
              payer: "0 объектов",
              amount: 0,
            },
          };
          return res.json(result);
        }

        // Get Excel headers - use the actual header row if available, fallback to first data row
        const excelHeaders = headerRow.length > 0 ? headerRow : Object.keys(data[0] as any).filter(h => h && h.trim().length > 0);
        console.log(`[Excel Import] Found ${excelHeaders.length} columns in uploaded file`, excelHeaders);

        // Get current table state for AI context
        const currentHeaders = await getSheetHeaders(accessToken, settings.spreadsheetId);
        const currentFieldMapping = settings.fieldMapping || {};
        console.log(`[Excel Import] Current table has ${currentHeaders.length} columns`);

        // Let AI process the entire import: analyze data, create columns, map fields, insert data
        const { processExcelImportWithAI } = await import("./openai-client");
        
        const importResult = await processExcelImportWithAI({
          excelData: data,
          excelHeaders,
          currentTableHeaders: currentHeaders,
          currentFieldMapping,
          spreadsheetId: settings.spreadsheetId,
          accessToken,
          userId,
        });

        console.log(`[Excel Import] AI processing complete:`, importResult);

        const result: DocumentProcessingResult = {
          success: importResult.success,
          message: importResult.message,
          extractedData: {
            payer: `${importResult.recordsAdded || 0} объектов`,
            amount: importResult.recordsAdded || 0,
          },
          error: importResult.error,
        };

        res.json(result);
        return;
      }

      // Check if file is Word
      if (isWord) {
        // Validate field mapping for Word files
        const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
        if (!validatedMapping) {
          const error = validateFieldMapping(settings.fieldMapping);
          return res.status(400).json({ 
            success: false,
            error: error || "Настройте соответствие полей для обработки Word документов" 
          });
        }

        // Import mammoth and extract text from Word document
        const mammoth = await import('mammoth');
        const extractRawText = mammoth.default?.extractRawText || mammoth.extractRawText;
        
        if (!extractRawText) {
          return res.status(500).json({
            success: false,
            error: "Ошибка обработки Word файла"
          });
        }
        
        const textResult = await extractRawText({ buffer: req.file.buffer });
        const documentText = textResult.value;
        
        if (!documentText || documentText.trim().length === 0) {
          const result: DocumentProcessingResult = {
            success: false,
            message: "",
            error: "Word файл пуст или не содержит текста",
          };
          return res.json(result);
        }

        // Get current table state for AI context
        const currentHeaders = await getSheetHeaders(accessToken, settings.spreadsheetId);
        
        // Get properties for AI context
        const properties = await readPropertiesWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping
        );

        // Build field types mapping for AI context using helper
        const allFieldTypes = buildFieldTypesMapping(settings);

        // Process the Word document content as text using already imported function
        const aiResult = await processTextWithAI(documentText, validatedMapping, properties, allFieldTypes);
        
        // Process AI actions (same as voice/text input)
        const actionResult = await processAIActions(
          aiResult,
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          userId,
          properties,
          documentText
        );

        const result: DocumentProcessingResult = {
          success: actionResult.success,
          message: actionResult.message || "Word документ обработан",
          extractedData: {
            payer: "Данные из Word",
            amount: 0,
          },
          error: actionResult.error,
        };

        res.json(result);
        return;
      }

      // Check if file is PDF
      const isPDF = req.file.mimetype === "application/pdf";
      
      if (isPDF) {
        // Extract text from PDF
        const { extractTextFromPDF } = await import("./pdf-helper");
        const documentText = await extractTextFromPDF(req.file.buffer);
        
        console.log(`[PDF Processing] Extracted ${documentText.length} characters from PDF`);
        
        // Для PDF требуется настроенный fieldMapping
        const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
        if (!validatedMapping) {
          const error = validateFieldMapping(settings.fieldMapping);
          return res.status(400).json({ 
            error: error || "Настройте соответствие полей для обработки PDF" 
          });
        }

        const properties = await readPropertiesWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping
        );

        // Build field types mapping for AI context using helper
        const allFieldTypes = buildFieldTypesMapping(settings);

        // Process PDF text with AI (same as voice/text input)
        const { processTextWithAI } = await import("./openai-client");
        const aiResult = await processTextWithAI(documentText, validatedMapping, properties, allFieldTypes);
        
        // Process AI actions (same as voice/text input)
        const actionResult = await processAIActions(
          aiResult,
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          userId,
          properties,
          documentText
        );

        const result: DocumentProcessingResult = {
          success: actionResult.success,
          message: actionResult.message || "PDF документ обработан",
          extractedData: {
            payer: "Данные из PDF",
            amount: 0,
          },
          error: actionResult.error,
        };

        res.json(result);
        return;
      }

      // Для изображений требуется настроенный fieldMapping
      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        const error = validateFieldMapping(settings.fieldMapping);
        return res.status(400).json({ 
          error: error || "Настройте соответствие полей для обработки изображений" 
        });
      }

      // Process with AI vision (for images only)
      console.log(`[Document Processing] Processing ${req.file.mimetype} file (${(req.file.buffer.length / 1024).toFixed(2)} KB)`);
      const aiResult = await processDocumentWithAI(req.file.buffer, validatedMapping);
      console.log(`[Document Processing] AI result:`, aiResult);

      // Check for errors before accessing properties
      if (aiResult.error || !aiResult.documentType) {
        const result: DocumentProcessingResult = {
          success: false,
          message: "",
          error: aiResult.error || "Не удалось распознать тип документа",
        };
        return res.json(result);
      }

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
        const propertyData: any = {
          address: aiResult.data.address || "",
          tenant: aiResult.data.tenant || "",
          contractDate: aiResult.data.contractDate || new Date().toISOString().split('T')[0],
          rentAmount: aiResult.data.rentAmount || 0,
          paymentDueDate: aiResult.data.paymentDueDate || new Date().toISOString().split('T')[0],
          paymentStatus: "ожидается",
        };

        // Add custom fields if present in the extracted data
        if (aiResult.data.customFields && Object.keys(aiResult.data.customFields).length > 0) {
          const cleanedCustomFields: Record<string, any> = {};
          Object.entries(aiResult.data.customFields).forEach(([key, value]) => {
            if (value !== null && value !== undefined && value !== "") {
              cleanedCustomFields[key] = value;
            }
          });
          if (Object.keys(cleanedCustomFields).length > 0) {
            propertyData.customFields = cleanedCustomFields;
            console.log(`[Document Processing] Adding custom fields from contract:`, cleanedCustomFields);
          }
        }

        await writePropertyWithMapping(
          accessToken,
          settings.spreadsheetId,
          validatedMapping,
          propertyData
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
      
      let errorMessage = error.message || "Failed to process document";
      
      if (errorMessage.includes("Quota exceeded") || errorMessage.includes("quota")) {
        errorMessage = "Превышен лимит запросов к Google Sheets. Пожалуйста, подождите минуту и попробуйте снова.";
      }
      
      const result: DocumentProcessingResult = {
        success: false,
        message: "",
        error: errorMessage,
      };
      res.status(500).json(result);
    }
  });

  // Preview document - load content for preview without processing
  app.post("/api/preview-document", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "File is required" });
      }

      const isExcel = req.file.mimetype === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
                      req.file.mimetype === "application/vnd.ms-excel";
      const isWord = req.file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                     req.file.mimetype === "application/msword";
      const isPDF = req.file.mimetype === "application/pdf";

      if (isExcel) {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const firstSheet = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheet];
        const data = XLSX.utils.sheet_to_json(worksheet);
        
        if (data.length === 0) {
          return res.json({ 
            type: "excel",
            sheetName: firstSheet,
            rowCount: 0,
            colCount: 0,
            rows: [],
            headers: []
          });
        }
        
        const headers = Object.keys(data[0] || {});
        return res.json({
          type: "excel",
          sheetName: firstSheet,
          rowCount: data.length,
          colCount: headers.length,
          headers: headers,
          rows: data.slice(0, 5)
        });
      } else if (isWord) {
        const mammoth = await import('mammoth');
        const extractRawText = mammoth.default?.extractRawText || mammoth.extractRawText;
        const textResult = await extractRawText({ buffer: req.file.buffer });
        const text = textResult.value || "";
        
        if (!text.trim()) {
          return res.json({ type: "word", fileSize: (req.file.size / 1024).toFixed(2), content: "Документ пуст" });
        }
        
        const lines = text.split('\n').slice(0, 20);
        return res.json({
          type: "word",
          fileSize: (req.file.size / 1024).toFixed(2),
          content: lines.join('\n'),
          totalLines: text.split('\n').length
        });
      } else if (isPDF) {
        try {
          const { pdfToPng } = await import('pdf-to-png-converter');
          
          // Convert first page of PDF to PNG
          const pages = await pdfToPng(req.file.buffer, {
            viewportScale: 1.5,
            pagesToProcess: [1]
          });
          
          if (pages && pages.length > 0) {
            const pageBuffer = pages[0].content;
            const base64 = pageBuffer.toString('base64');
            
            return res.json({
              type: "pdf-image",
              fileSize: (req.file.size / 1024).toFixed(2),
              image: `data:image/png;base64,${base64}`
            });
          }
        } catch (e: any) {
          console.error("PDF conversion error:", e.message);
        }
        
        // Fallback if conversion fails
        return res.json({
          type: "pdf",
          fileSize: (req.file.size / 1024).toFixed(2),
          content: "PDF документ загружен"
        });
      } else {
        return res.status(400).json({ error: "Unsupported file type" });
      }
    } catch (error: any) {
      console.error("Error previewing document:", error);
      res.status(500).json({ error: error.message || "Failed to preview document" });
    }
  });

  // Google OAuth - Get authorization URL (returns as JSON so frontend can open directly)
  app.get("/api/google-sheets/auth-url", async (req, res) => {
    try {
      const { getAuthUrl } = await import("./google-oauth");
      const userId = (req.query.uid as string) || req.session.userId || "demo-user";
      console.log(`[OAuth] Auth URL endpoint called for userId: ${userId}`);
      const authUrl = getAuthUrl(userId);
      console.log(`[OAuth] Generated authUrl:`, authUrl.substring(0, 120) + "...");
      res.json({ url: authUrl });
    } catch (error: any) {
      console.error(`[OAuth] Auth URL error:`, error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // Google OAuth - Callback handler
  app.get("/api/google-sheets/callback", async (req, res) => {
    console.log(`\n\n${'='.repeat(80)}`);
    console.log(`[OAuth] ===== CALLBACK ENDPOINT HIT =====`);
    console.log(`[OAuth] Full URL: ${req.originalUrl}`);
    console.log(`[OAuth] Query params:`, req.query);
    console.log(`[OAuth] Session ID: ${req.sessionID}`);
    console.log(`[OAuth] Session userID: ${req.session.userId}`);
    console.log(`${'='.repeat(80)}\n`);
    
    try {
      const { code, error, state } = req.query;
      const callbackTime = new Date().toISOString();
      
      console.log(`[OAuth] CALLBACK: Received at ${callbackTime}`);
      console.log(`[OAuth] CALLBACK: code=${!!code}, error=${error}, state=${state}`);
      
      if (error) {
        console.log(`[OAuth] CALLBACK: Error returned by Google: ${error}`);
        return res.send(`<h1>Authorization Failed</h1><p>${error}</p>`);
      }

      if (!code || typeof code !== "string") {
        console.log(`[OAuth] CALLBACK: Missing or invalid code`);
        return res.status(400).send("Missing authorization code");
      }

      // Extract userId from state parameter (passed during auth flow)
      // State contains the userId that was passed to getAuthUrl()
      const userId = (typeof state === 'string' && state.startsWith('user_')) ? state : "demo-user";
      console.log(`[OAuth] CALLBACK: Using userId from state: ${userId}`);

      // Check if tokens exist before updating
      const settingsBefore = await storage.getUserSettings(userId);
      console.log(`[OAuth] CALLBACK: Tokens BEFORE update:`, settingsBefore?.oauthTokens ? "EXISTS" : "NONE");

      const { getTokensFromCode } = await import("./google-oauth");
      const tokens = await getTokensFromCode(code);
      
      await storage.updateOAuthTokens(userId, {
        access_token: tokens.access_token || "",
        refresh_token: tokens.refresh_token,
        expiry_date: tokens.expiry_date,
      });

      const settingsAfter = await storage.getUserSettings(userId);
      console.log(`[OAuth] CALLBACK: Tokens AFTER update:`, settingsAfter?.oauthTokens ? "EXISTS" : "NONE");
      if (settingsAfter?.oauthTokens?.access_token) {
        console.log(`[OAuth] ✅ CALLBACK: Access token found:`, settingsAfter.oauthTokens.access_token.slice(0, 20) + "...");
      }
      console.log(`[OAuth] ✅ CALLBACK: Tokens saved for user ${userId} at ${callbackTime}`);

      // Set the userId in the popup's session to match the tokens we just saved
      req.session.userId = userId;
      await new Promise((resolve) => req.session.save((err: any) => resolve(err)));
      console.log(`[OAuth] CALLBACK: Set session userId to ${userId}`);
      
      // Wait a bit to ensure everything is committed before callback response
      await new Promise(resolve => setTimeout(resolve, 200));

      // Return HTML that sends message to parent window and closes popup
      res.send(`
        <html>
          <head><title>Authorization Complete</title></head>
          <body>
            <h1>✓ Authorization Successful!</h1>
            <p>Setting up connection...</p>
            <script>
              // Notify parent window that OAuth was successful
              if (window.opener) {
                window.opener.postMessage(
                  { type: 'oauth_success', userId: '${userId}' },
                  '*'
                );
                console.log('[OAuth Popup] Sent success message to parent, closing...');
              }
              // Close popup after a brief delay
              setTimeout(() => window.close(), 500);
            </script>
          </body>
        </html>
      `);
    } catch (error: any) {
      console.error(`[OAuth] CALLBACK ERROR:`, error.message);
      res.status(500).send(`<h1>Error</h1><p>${error.message}</p><script>setTimeout(()=>window.close(),2000);</script>`);
    }
  });

  // Verify authorization endpoint
  app.post("/api/google-sheets/verify", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const userSettings = await storage.getOrCreateUserSettings(userId);

      const isConnected = !!userSettings.oauthTokens?.access_token;
      console.log(`[OAuth] VERIFY: userId=${userId}, hasTokens=${isConnected}, tokenObj=${userSettings.oauthTokens ? "EXISTS" : "NULL"}`);

      if (isConnected) {
        res.json({ connected: true, message: "Successfully authorized" });
      } else {
        res.status(401).json({ connected: false, error: "User has not authorized Google Sheets" });
      }
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/google-sheets/list", async (req, res) => {
    // Prevent caching of OAuth-dependent endpoints
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    const userId = req.session.userId || "demo-user";
    try {
      console.log(`[List] Current userId: ${userId}, sessionId: ${req.sessionID}`);
      const settings = await storage.getUserSettings(userId);


      if (!settings?.oauthTokens?.access_token) {

        return res.status(401).json({ error: "Not authenticated" });
      }

      // Use per-user OAuth drive client to access Drive API
      console.log(`[List] Getting spreadsheets for user ${userId}...`);
      const drive = await getUncachableDriveClient(userId);
      
      // List user's spreadsheets from Google Drive
      const response = await drive.files.list({
        q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
        fields: 'files(id, name, webViewLink)',
        pageSize: 100,
        orderBy: 'modifiedTime desc',
      });

      const spreadsheets = response.data.files?.map((file) => ({
        id: file.id!,
        name: file.name!,
        url: file.webViewLink!,
      })) || [];
      
      console.log(`[List] Found ${spreadsheets.length} spreadsheets for user ${userId}`);
      res.json(spreadsheets);
    } catch (error: any) {
      console.error("Error listing spreadsheets:", error);
      
      // Check if this is the "unregistered callers" error (API not enabled)
      if (error?.message?.includes("unregistered callers") || error?.status === 403) {
        const helpMessage = "Method doesn't allow unregistered callers (callers without established identity). Please use API Key or other form of API consumer identity to call this API. You need to enable Google Drive API and Google Sheets API in Google Cloud Console for your project.";
        console.error(`[List] API not enabled error for user ${userId}:`, helpMessage);
        res.status(500).json({ error: helpMessage });
      } else {
        res.status(500).json({ error: error.message || "Failed to list spreadsheets" });
      }
    }
  });

  // Create template spreadsheet
  app.post("/api/google-sheets/create-template", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const settings = await storage.getUserSettings(userId);

      if (!settings?.oauthTokens?.access_token) {
        console.log(`[Template] User ${userId} not authenticated`);
        return res.status(401).json({ error: "Not authenticated" });
      }

      const sheetsClient = await getUncachableGoogleSheetClient(userId);
      
      const spreadsheet = await sheetsClient.spreadsheets.create({
        requestBody: {
          properties: {
            title: `Управление арендой ${new Date().toLocaleDateString('ru-RU')}`,
          },
          sheets: [{
            properties: { title: 'Объекты' },
          }],
        },
      });

      const id = spreadsheet.data.spreadsheetId;
      const name = spreadsheet.data.properties?.title;
      
      // Add headers to the sheet
      await sheetsClient.spreadsheets.values.update({
        spreadsheetId: id,
        range: 'Объекты!A1:I1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [[
            'ID',
            'Адрес',
            'Арендатор',
            'Дата контракта',
            'Сумма аренды',
            'Дата оплаты',
            'Статус',
            'Последняя оплата',
            'Заметки',
          ]],
        },
      });

      console.log(`[Template] Created template spreadsheet ${id} for user ${userId}`);
      res.json({ id, name, url: `https://docs.google.com/spreadsheets/d/${id}` });
    } catch (error: any) {
      console.error("Error creating template spreadsheet:", error);
      res.status(500).json({ error: error.message || "Failed to create template spreadsheet" });
    }
  });

  // Get spreadsheet headers
  app.get("/api/google-sheets/headers/:spreadsheetId", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const { spreadsheetId } = req.params;
      const settings = await storage.getUserSettings(userId); // Use `storage` alias

      if (!settings?.oauthTokens?.access_token) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Check if token is expired and refresh if needed
      let accessToken = settings.oauthTokens.access_token;
      if (settings.oauthTokens.expiry_date && settings.oauthTokens.expiry_date < Date.now()) {
        if (settings.oauthTokens.refresh_token) {
          const newTokens = await refreshAccessToken(settings.oauthTokens.refresh_token);
          accessToken = newTokens.access_token!;

          await storage.updateOAuthTokens(userId, { // Use `storage` alias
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
  app.get("/api/user-settings", async (req, res) => {
    // Prevent caching to ensure OAuth status is always current
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    try {
      const userId = req.session.userId || "demo-user";
      const settings = await storage.getOrCreateUserSettings(userId); // Use `storage` alias
      
      // Clear spreadsheet data if no valid OAuth tokens
      if (!settings?.oauthTokens?.access_token) {
        if (settings.spreadsheetId || settings.fieldMapping) {
          console.log(`[Auth] Clearing phantom spreadsheet data for user ${userId} (no valid tokens)`);
          await storage.updateUserSettings(userId, {
            spreadsheetId: undefined,
            spreadsheetName: undefined,
            fieldMapping: undefined,
          });
          // Return cleared settings
          const clearedSettings = await storage.getUserSettings(userId);
          res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
          return res.json(clearedSettings);
        }
      }
      
      // If we have spreadsheetId and fieldMapping, fetch custom fields from Google Sheet
      if (settings.spreadsheetId && settings.fieldMapping && settings.oauthTokens?.access_token) {
        try {
          const { getCustomFieldsFromSheet } = await import("./google-oauth");
          const customFields = await getCustomFieldsFromSheet(
            settings.oauthTokens.access_token,
            settings.spreadsheetId,
            settings.fieldMapping
          );
          
          // Merge with stored field types mapping
          const fieldTypesMapping = settings.fieldTypesMapping || {};
          const customFieldsWithTypes = customFields.map(field => ({
            ...field,
            type: fieldTypesMapping[field.name] || field.type, // Use stored type or default
          }));
          
          // Return settings with custom fields from Google Sheet
          res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
          return res.json({ ...settings, customFields: customFieldsWithTypes });
        } catch (error: any) {
          console.warn("[UserSettings] Error fetching custom fields from sheet:", error.message);
          // Fall back to returning settings without custom fields
        }
      }
      
      res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      res.json(settings);
    } catch (error: any) {
      console.error("Error getting user settings:", error);
      res.status(500).json({ error: error.message || "Failed to get user settings" });
    }
  });

  // Update spreadsheet
  app.post("/api/user-settings/spreadsheet", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

      // Validate request body
      const validation = updateSpreadsheetRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { spreadsheetId, spreadsheetName } = validation.data;
      
      // Check if we're switching to a different spreadsheet
      const currentSettings = await storage.getUserSettings(userId);
      const isSwitchingSpreadsheet = currentSettings?.spreadsheetId && currentSettings.spreadsheetId !== spreadsheetId;

      if (isSwitchingSpreadsheet) {
        console.log(`[Spreadsheet] User ${userId} switching from ${currentSettings.spreadsheetId} to ${spreadsheetId}`);
        console.log(`[Spreadsheet] CLEARING old fieldMapping, customFields, and fieldTypesMapping`);
        console.log(`[Spreadsheet] AUTO-DETECTING new fieldMapping from table headers...`);
        
        // Get OAuth token for fetching headers
        if (!currentSettings?.oauthTokens?.access_token) {
          return res.status(401).json({ error: "Not authenticated" });
        }
        
        try {
          // Get new table headers for auto-detection
          const { getSheetHeaders } = await import("./google-oauth");
          const newHeaders = await getSheetHeaders(currentSettings.oauthTokens.access_token, spreadsheetId);
          
          // AUTO-DETECT field mapping from headers
          const detectedMapping = detectFieldMapping(newHeaders);
          console.log(`[Spreadsheet] Auto-detected mapping from ${newHeaders.length} headers:`, detectedMapping);
          
          // When switching spreadsheets, update with cleared field mappings and new auto-detected mapping
          const settings = await storage.updateUserSettings(userId, {
            spreadsheetId,
            spreadsheetName,
            fieldMapping: detectedMapping,  // Use auto-detected mapping
            customFields: undefined,        // Clear old custom fields
            fieldTypesMapping: undefined,   // Clear old type mappings
          });
          
          res.json(settings);
        } catch (headerError: any) {
          console.warn(`[Spreadsheet] Failed to auto-detect mapping:`, headerError.message);
          
          // Fallback: just clear old mappings without auto-detect
          const settings = await storage.updateUserSettings(userId, {
            spreadsheetId,
            spreadsheetName,
            fieldMapping: undefined,
            customFields: undefined,
            fieldTypesMapping: undefined,
          });
          
          res.json(settings);
        }
      } else {
        // First time connecting or updating same spreadsheet
        console.log(`[Spreadsheet] User ${userId} first time or updating same spreadsheet ${spreadsheetId}`);
        console.log(`[Spreadsheet] AUTO-DETECTING fieldMapping from table headers...`);
        
        // Get OAuth token for fetching headers
        const freshSettings = await storage.getUserSettings(userId);
        if (!freshSettings?.oauthTokens?.access_token) {
          return res.status(401).json({ error: "Not authenticated" });
        }
        
        try {
          // Get table headers for auto-detection
          const { getSheetHeaders } = await import("./google-oauth");
          const newHeaders = await getSheetHeaders(freshSettings.oauthTokens.access_token, spreadsheetId);
          
          // AUTO-DETECT field mapping from headers
          const detectedMapping = detectFieldMapping(newHeaders);
          console.log(`[Spreadsheet] Auto-detected mapping from ${newHeaders.length} headers:`, detectedMapping);
          
          // Update with auto-detected mapping
          const settings = await storage.updateUserSettings(userId, {
            spreadsheetId,
            spreadsheetName,
            fieldMapping: detectedMapping,
          });
          
          res.json(settings);
        } catch (headerError: any) {
          console.warn(`[Spreadsheet] Failed to auto-detect mapping:`, headerError.message);
          
          // Fallback: use original updateSpreadsheet method (which doesn't set fieldMapping)
          const settings = await storage.updateSpreadsheet(
            userId,
            spreadsheetId,
            spreadsheetName
          );

          res.json(settings);
        }
      }
    } catch (error: any) {
      console.error("Error updating spreadsheet:", error);
      res.status(500).json({ error: error.message || "Failed to update spreadsheet" });
    }
  });

  // Update field mapping
  app.post("/api/user-settings/field-mapping", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

      // Validate request body
      const validation = updateFieldMappingRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { fieldMapping } = validation.data;

      const settings = await storage.updateFieldMapping( // Use `storage` alias
        userId,
        fieldMapping
      );

      res.json(settings);
    } catch (error: any) {
      console.error("Error updating field mapping:", error);
      res.status(500).json({ error: error.message || "Failed to update field mapping" });
    }
  });

  // Get app settings
  app.get("/api/app-settings", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const settings = await appSettingsStorage.getOrCreateAppSettings(userId);
      res.json({
        currency: settings.currency || "RUB",
        dateFormat: settings.dateFormat || "dd.MM.yyyy",
        notificationsEnabled: settings.notificationsEnabled !== "false",
        overdueAlerts: settings.overdueAlerts !== "false",
        columnVisibility: settings.visibleColumns ? JSON.parse(settings.visibleColumns) : {
          address: true,
          tenant: true,
          rent: true,
          status: true,
          date: true,
          notes: true,
        },
      });
    } catch (error: any) {
      console.error("Error getting app settings:", error);
      res.status(500).json({ error: error.message || "Failed to get app settings" });
    }
  });

  // Update app settings
  app.post("/api/app-settings", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const { currency, dateFormat, notificationsEnabled, overdueAlerts, visibleColumns } = req.body;

      const settings = await appSettingsStorage.updateAppSettings(userId, {
        currency: currency || "RUB",
        dateFormat: dateFormat || "dd.MM.yyyy",
        notificationsEnabled: String(notificationsEnabled !== false),
        overdueAlerts: String(overdueAlerts !== false),
        visibleColumns: visibleColumns ? JSON.stringify(visibleColumns) : undefined,
      });

      if (!settings) {
        return res.status(500).json({ error: "Failed to update settings" });
      }

      res.json({
        currency: settings.currency || "RUB",
        dateFormat: settings.dateFormat || "dd.MM.yyyy",
        notificationsEnabled: settings.notificationsEnabled !== "false",
        overdueAlerts: settings.overdueAlerts !== "false",
        columnVisibility: settings.visibleColumns ? JSON.parse(settings.visibleColumns) : {
          address: true,
          tenant: true,
          rent: true,
          status: true,
          date: true,
          notes: true,
        },
      });
    } catch (error: any) {
      console.error("Error updating app settings:", error);
      res.status(500).json({ error: error.message || "Failed to update app settings" });
    }
  });

  // Update OAuth tokens
  app.post("/api/user-settings/oauth-tokens", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";

      // Validate request body
      const validation = updateOAuthTokensRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Неверные данные",
          details: validation.error.errors 
        });
      }

      const { access_token, refresh_token, expiry_date } = validation.data;

      const settings = await storage.updateOAuthTokens(userId, { // Use `storage` alias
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

  // Disconnect from Google Sheets (clear OAuth tokens AND spreadsheet data)
  app.post("/api/google-sheets/disconnect", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      console.log(`[OAuth] DISCONNECT: Starting for user ${userId}`);
      
      // Clear OAuth tokens AND spreadsheet data completely using NULL (not undefined)
      const settings = await storage.updateUserSettings(userId, {
        oauthTokens: null,
        spreadsheetId: null,
        spreadsheetName: null,
        fieldMapping: null,
      });

      console.log(`[OAuth] DISCONNECT: Tokens cleared to null for user ${userId}`);
      console.log(`[OAuth] DISCONNECT: Tokens after update:`, settings.oauthTokens);
      
      res.json({ success: true, message: "Отключено от Google Sheets" });
    } catch (error: any) {
      console.error("[OAuth] DISCONNECT ERROR:", error);
      res.status(500).json({ error: error.message || "Failed to disconnect" });
    }
  });

  // Delete spreadsheet from Google Drive
  app.post("/api/google-sheets/delete-spreadsheet", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const { spreadsheetId } = req.body;

      console.log(`[Delete] Starting delete for spreadsheetId: ${spreadsheetId}, userId: ${userId}`);

      if (!spreadsheetId) {
        return res.status(400).json({ error: "Spreadsheet ID is required" });
      }

      const settings = await storage.getUserSettings(userId);

      if (!settings?.oauthTokens?.access_token) {
        console.log(`[Delete] Not authenticated for user ${userId}`);
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Delete the file from Google Drive
      console.log(`[Delete] Getting drive client for user ${userId}...`);
      const driveClient = await getUncachableDriveClient(userId);
      
      console.log(`[Delete] Deleting file ${spreadsheetId}...`);
      await driveClient.files.delete({
        fileId: spreadsheetId,
      });
      
      console.log(`[Delete] File deleted successfully`);

      // If the deleted spreadsheet is the currently selected one, clear it from user settings
      if (settings.spreadsheetId === spreadsheetId) {
        console.log(`[Delete] Deleted spreadsheet is the current one, clearing from settings`);
        await storage.updateUserSettings(userId, {
          spreadsheetId: null,
          spreadsheetName: null,
          fieldMapping: null,
        });
      }

      console.log(`[Delete] Successfully deleted spreadsheet ${spreadsheetId} for user ${userId}`);
      res.json({ success: true, message: "Таблица удалена" });
    } catch (error: any) {
      console.error("[Delete] Error deleting spreadsheet:", error);
      console.error("[Delete] Error details:", {
        message: error.message,
        status: error.status,
        code: error.code,
      });
      
      // Check if it's a permission error
      if (error.message?.includes("forbidden") || error.status === 403) {
        return res.status(403).json({ error: "Нет прав на удаление этой таблицы" });
      }
      
      res.status(500).json({ error: error.message || "Failed to delete spreadsheet" });
    }
  });

  // Delete user settings
  app.delete("/api/user-settings", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const deleted = await storage.deleteUserSettings(userId); // Use `storage` alias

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

      // Extract city name (last part after comma, or the whole address if no comma)
      const addressParts = address.split(',').map(p => p.trim());
      let cityName = addressParts[addressParts.length - 1];
      
      // Remove apartment number (кв. X) but keep street and house number
      let streetAddress = address
        .replace(/,?\s*кв\.?\s*\d+\s*/gi, '') // Remove "кв. 143" or "кв 143"
        .replace(/,?\s*квартира\s+\d+\s*/gi, '') // Remove "квартира 143"
        .replace(/,?\s*Россия\s*/gi, '') // Remove "Россия"
        .replace(/,?\s*\d{6}\s*$/gi, '') // Remove 6-digit postal code at end
        .replace(/,?\s*[А-Яа-я\s]+\s+обл\.?\s*/gi, '') // Remove region suffixes
        .replace(/,?\s*[А-Яа-я\s]+\s+край\s*/gi, '') // Remove "край"
        .replace(/,?\s*д\.?\s+/g, ', ') // Replace "д. 102" with ", 102" for better Nominatim parsing
        .trim();

      console.log(`[Geocode] Original: "${address}" → City: "${cityName}" → Street address: "${streetAddress}"`);

      let data = [];
      
      // Strategy 1: Try street address + city
      if (streetAddress.includes('ул.') || streetAddress.includes('пр.')) {
        const searchAddress = streetAddress + ", " + cityName + ", Россия";
        console.log(`[Geocode] Strategy 1 - Trying street address: "${searchAddress}"`);
        let response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchAddress)}&limit=1&countrycodes=ru`, {
          headers: { "User-Agent": "RentalManagement/1.0" }
        });

        if (response.ok) {
          data = await response.json();
        }
      }

      // Strategy 2: Try street address without city
      if (data.length === 0 && streetAddress.includes('ул.')) {
        console.log(`[Geocode] Strategy 2 - Trying street address without city: "${streetAddress}"`);
        let response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(streetAddress + ", Россия")}&limit=1&countrycodes=ru`, {
          headers: { "User-Agent": "RentalManagement/1.0" }
        });

        if (response.ok) {
          data = await response.json();
        }
      }

      // Strategy 3: Try city only
      if (data.length === 0) {
        console.log(`[Geocode] Strategy 3 - Trying city only: "${cityName}"`);
        let response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cityName + ", Россия")}&limit=1&countrycodes=ru`, {
          headers: { "User-Agent": "RentalManagement/1.0" }
        });

        if (response.ok) {
          data = await response.json();
        }
      }

      if (data.length === 0) {
        return res.status(404).json({ 
          error: "Адрес не найден. Попробуйте указать адрес в формате: ул. Название, номер дома, Город",
          address 
        });
      }

      const result = data[0];
      console.log(`[Geocode] Found: ${result.display_name} (${result.lat}, ${result.lon})`);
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

  // Update custom fields
  app.post("/api/custom-fields", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const { customFields } = req.body;

      if (!Array.isArray(customFields)) {
        return res.status(400).json({ error: "customFields должен быть массивом" });
      }

      // Validate custom fields structure
      for (const field of customFields) {
        if (!field.name || typeof field.name !== "string") {
          return res.status(400).json({ error: "Каждое поле должно иметь название" });
        }
        if (!field.type || !["text", "number", "date", "money"].includes(field.type)) {
          return res.status(400).json({ error: "Недопустимый тип поля" });
        }
      }

      // Get user settings to check if they have a spreadsheet connected
      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings || !userSettings.settings.spreadsheetId) {
        return res.status(400).json({ 
          error: "Сначала подключите Google Sheets таблицу в настройках" 
        });
      }

      const { settings, accessToken } = userSettings;

      // Get current custom fields from Google Sheet (not from DB, as they're no longer stored there)
      const { getCustomFieldsFromSheet } = await import("./google-oauth");
      let currentCustomFields: Array<{ name: string; type: string }> = [];
      
      try {
        if (settings.spreadsheetId && settings.fieldMapping) {
          currentCustomFields = await getCustomFieldsFromSheet(
            accessToken,
            settings.spreadsheetId,
            settings.fieldMapping
          );
        }
      } catch (error: any) {
        console.warn("[CustomFields] Warning: Could not fetch current custom fields from sheet:", error.message);
        // Continue anyway - we'll try to add/remove based on what was sent
      }
      
      const newFields = customFields.filter(
        field => !currentCustomFields.some(cf => cf.name === field.name)
      );
      const removedFields = currentCustomFields.filter(
        field => !customFields.some(cf => cf.name === field.name)
      );
      
      // Store field types mapping in settings for later retrieval
      const fieldTypesMapping: Record<string, string> = {};
      for (const field of customFields) {
        fieldTypesMapping[field.name] = field.type;
      }

      // Add new columns to Google Sheets
      const { addColumnToSheet, deleteColumnFromSheet } = await import("./google-oauth");

      for (const field of newFields) {
        try {
          await addColumnToSheet(
            accessToken,
            settings.spreadsheetId!,
            field.name
          );
          console.log(`[CustomFields] Added column "${field.name}" to spreadsheet`);
        } catch (error: any) {
          console.error(`[CustomFields] Error adding column "${field.name}":`, error.message);
          throw new Error(`Не удалось добавить колонку "${field.name}": ${error.message}`);
        }
      }

      // Remove deleted columns from Google Sheets
      for (const field of removedFields) {
        try {
          await deleteColumnFromSheet(
            accessToken,
            settings.spreadsheetId!,
            field.name
          );
          console.log(`[CustomFields] Removed column "${field.name}" from spreadsheet`);
        } catch (error: any) {
          console.error(`[CustomFields] Error removing column "${field.name}":`, error.message);
          // Don't throw error on removal, just log it
        }
      }

      // Update field mapping to include new custom fields and remove deleted ones
      const updatedMapping = { ...(settings.fieldMapping || {}) };

      // Add new fields to mapping (no custom_ prefix)
      for (const field of newFields) {
        updatedMapping[field.name] = field.name;
      }

      // Remove deleted fields from mapping
      for (const field of removedFields) {
        delete updatedMapping[field.name];
      }

      await storage.updateFieldMapping(userId, updatedMapping); // Use `storage` alias
      
      // Update customFields in DB to preserve type information
      await storage.updateCustomFields(userId, customFields);
      
      // Store field types mapping in settings for display purposes
      if (Object.keys(fieldTypesMapping).length > 0) {
        await storage.updateUserSettings(userId, { // Use `storage` alias
          fieldTypesMapping: fieldTypesMapping,
        });
      }

      console.log(`[CustomFields] Updated custom fields for user ${userId}:`, customFields);
      res.json({ success: true, customFields });
    } catch (error: any) {
      console.error("Error updating custom fields:", error);
      res.status(500).json({ error: error.message || "Failed to update custom fields" });
    }
  });

  // DEBUG ENDPOINT - Проверка что передаётся в AI
  app.get("/api/debug/ai-data", async (req, res) => {
    try {
      const userId = req.session.userId || "demo-user";
      const userSettings = await getUserSettingsWithToken(userId);

      if (!userSettings) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { settings, accessToken } = userSettings;

      if (!settings.spreadsheetId) {
        return res.status(400).json({ error: "No spreadsheet selected" });
      }

      const validatedMapping = getValidatedFieldMapping(settings.fieldMapping);
      if (!validatedMapping) {
        return res.status(400).json({ error: "Invalid field mapping" });
      }

      // Read properties
      const properties = await readPropertiesWithMapping(
        accessToken,
        settings.spreadsheetId,
        validatedMapping
      );

      // Build field types
      const allFieldTypes = buildFieldTypesMapping(settings);

      // Format table like AI sees it - со ВСЕМИ полями включая кастомные
      const tableJsonList = properties && properties.length > 0
        ? properties.map((p: any, i: number) => {
            const row: any = {
              index: i,
              tenant: p.tenant,
              address: p.address,
              contractDate: p.contractDate || "",
              rentAmount: p.rentAmount || 0,
              paymentDueDate: p.paymentDueDate || "",
              paymentStatus: p.paymentStatus || "",
              lastPaymentDate: p.lastPaymentDate || "",
              notes: p.notes || ""
            };
            
            // Добавляем ВСЕ кастомные поля как есть (без префиксов)
            if (p.customFields && typeof p.customFields === 'object') {
              Object.assign(row, p.customFields);
            }
            
            return row;
          })
        : [];

      // Determine standard vs custom fields
      const STANDARD_FIELDS = ["index", "tenant", "address", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"];
      const allFieldNames = new Set<string>();
      tableJsonList.forEach((row: any) => {
        Object.keys(row).forEach(key => allFieldNames.add(key));
      });
      const customFieldNames = Array.from(allFieldNames).filter(f => !STANDARD_FIELDS.includes(f));

      // Return debug info
      res.json({
        success: true,
        userId,
        spreadsheetId: settings.spreadsheetId,
        totalProperties: properties.length,
        fieldMapping: validatedMapping,
        fieldTypes: allFieldTypes,
        standardFields: STANDARD_FIELDS.filter(f => allFieldNames.has(f)),
        customFields: customFieldNames,
        tableDataForAI: {
          count: tableJsonList.length,
          allTenants: tableJsonList.map((p: any) => p.tenant),
          firstTenant: tableJsonList.length > 0 ? tableJsonList[0] : null,
          fieldsInFirstRow: tableJsonList.length > 0 ? Object.keys(tableJsonList[0]).sort() : []
        },
        sampleAIWillSee: {
          message: "AI gets FULL table with ALL fields (standard + custom) for context and updates",
          totalFields: allFieldNames.size,
          standardFieldsCount: STANDARD_FIELDS.filter(f => allFieldNames.has(f)).length,
          customFieldsCount: customFieldNames.length
        }
      });
    } catch (error: any) {
      console.error("Debug endpoint error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
