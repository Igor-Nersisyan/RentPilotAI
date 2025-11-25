// Google Sheets integration using per-user OAuth tokens
import { google } from 'googleapis';
import { userSettingsStorage as storage } from './storage';
import { getOAuth2Client } from './google-oauth';

/**
 * Get uncachable Google Sheets client using user's OAuth token
 * Always call this function to get a fresh client (tokens can expire)
 */
export async function getUncachableGoogleSheetClient(userId: string) {
  const userSettings = await storage.getUserSettings(userId);
  
  if (!userSettings?.oauthTokens?.access_token) {
    throw new Error('User has not authorized Google Sheets');
  }

  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({
    access_token: userSettings.oauthTokens.access_token,
    refresh_token: userSettings.oauthTokens.refresh_token,
  });

  return google.sheets({ version: 'v4', auth: oauth2Client });
}

/**
 * Get uncachable Google Drive client using user's OAuth token
 */
export async function getUncachableDriveClient(userId: string) {
  const userSettings = await storage.getUserSettings(userId);
  
  if (!userSettings?.oauthTokens?.access_token) {
    throw new Error('User has not authorized Google Sheets');
  }

  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({
    access_token: userSettings.oauthTokens.access_token,
    refresh_token: userSettings.oauthTokens.refresh_token,
  });

  return google.drive({ version: 'v3', auth: oauth2Client });
}

export interface SheetProperty {
  id: string;
  address: string;
  tenant: string;
  contractDate: string;
  rentAmount: number;
  paymentDueDate: string;
  paymentStatus: string;
  lastPaymentDate?: string;
  notes?: string;
}

export async function readPropertiesFromSheet(userId: string, spreadsheetId: string, fieldMapping?: Record<string, string>): Promise<any[]> {
  const sheets = await getUncachableGoogleSheetClient(userId);

  // Get headers first to determine dynamic range
  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!1:1',
  });

  const headers = headerResponse.data.values?.[0] || [];
  const lastColumn = String.fromCharCode(64 + headers.length); // A=65, so A=1=65, Z=26=90

  // Read all data with dynamic range based on actual headers
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `Объекты!A2:${lastColumn}`,
  });

  const rows = response.data.values || [];

  // Create reverse mapping from column index to field name
  const columnToField: Record<number, string> = {};
  if (fieldMapping) {
    Object.entries(fieldMapping).forEach(([sheetHeader, propertyField]) => {
      const columnIndex = headers.indexOf(sheetHeader);
      if (columnIndex !== -1) {
        columnToField[columnIndex] = propertyField;
      }
    });
  }

  return rows.map((row, index) => {
    const property: any = { id: row[0] || String(index + 1) };
    
    // Map all columns to their corresponding fields
    row.forEach((value: any, colIndex: number) => {
      const fieldName = columnToField[colIndex];
      if (fieldName) {
        // Handle custom fields
        if (fieldName.startsWith('custom_')) {
          if (!property.customFields) property.customFields = {};
          const cleanFieldName = fieldName.substring(7); // Remove 'custom_' prefix
          property.customFields[cleanFieldName] = value || undefined;
        } else {
          // Handle standard fields
          if (fieldName === 'rentAmount') {
            property[fieldName] = parseFloat(value) || 0;
          } else {
            property[fieldName] = value || (fieldName === 'paymentStatus' ? 'pending' : undefined);
          }
        }
      }
    });

    return property;
  });
}

export async function writePropertyToSheet(
  userId: string,
  property: Omit<SheetProperty, 'id'> & { customFields?: Record<string, any> },
  spreadsheetId: string,
  fieldMapping?: Record<string, string>
): Promise<void> {
  const sheets = await getUncachableGoogleSheetClient(userId);

  // Get headers to determine column order
  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!1:1',
  });

  const headers = headerResponse.data.values?.[0] || [];
  const properties = await readPropertiesFromSheet(userId, spreadsheetId, fieldMapping);
  const nextId = String(properties.length + 1);

  // Build row values matching header columns
  const rowValues: any[] = [];
  headers.forEach((header, index) => {
    if (index === 0) {
      // ID column
      rowValues.push(nextId);
    } else if (fieldMapping) {
      // Find which field maps to this header
      const mappedField = fieldMapping[header];
      if (mappedField) {
        if (mappedField.startsWith('custom_')) {
          const customFieldName = mappedField.substring(7);
          rowValues.push(property.customFields?.[customFieldName] || '');
        } else {
          rowValues.push((property as any)[mappedField] || '');
        }
      } else {
        rowValues.push('');
      }
    } else {
      rowValues.push('');
    }
  });

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `Объекты!A:${String.fromCharCode(64 + headers.length)}`,
    valueInputOption: 'RAW',
    requestBody: { values: [rowValues] },
  });
}

export async function updatePropertyInSheet(
  userId: string,
  rowIndex: number,
  property: Partial<SheetProperty>,
  spreadsheetId: string,
  fieldMapping?: Record<string, string>
): Promise<void> {
  const sheets = await getUncachableGoogleSheetClient(userId);

  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!1:1',
  });

  const headers = headerResponse.data.values?.[0] || [];

  const currentData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `Объекты!${rowIndex + 2}:${rowIndex + 2}`,
  });

  const currentRow = currentData.data.values?.[0] || [];
  const reverseMapping: Record<string, number> = {};

  if (fieldMapping) {
    Object.entries(fieldMapping).forEach(([sheetHeader, propertyField]) => {
      const columnIndex = headers.indexOf(sheetHeader);
      if (columnIndex !== -1) {
        const cleanField = propertyField.startsWith('custom_') 
          ? propertyField.substring(7) 
          : propertyField;
        reverseMapping[cleanField] = columnIndex;
      }
    });
  }

  const updatedRow = [...currentRow];

  Object.entries(property).forEach(([key, value]) => {
    const columnIndex = reverseMapping[key];
    if (columnIndex !== undefined && value !== undefined) {
      updatedRow[columnIndex] = value;
    }
  });

  while (updatedRow.length < headers.length) {
    updatedRow.push('');
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `Объекты!A${rowIndex + 2}:${String.fromCharCode(65 + headers.length - 1)}${rowIndex + 2}`,
    valueInputOption: 'RAW',
    requestBody: { values: [updatedRow] },
  });
}
