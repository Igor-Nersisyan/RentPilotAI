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

export async function readPropertiesFromSheet(userId: string, spreadsheetId: string): Promise<SheetProperty[]> {
  const sheets = await getUncachableGoogleSheetClient(userId);

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!A2:I',
  });

  const rows = response.data.values || [];

  return rows.map((row, index) => ({
    id: row[0] || String(index + 1),
    address: row[1] || '',
    tenant: row[2] || '',
    contractDate: row[3] || '',
    rentAmount: parseFloat(row[4]) || 0,
    paymentDueDate: row[5] || '',
    paymentStatus: row[6] || 'pending',
    lastPaymentDate: row[7] || undefined,
    notes: row[8] || undefined,
  }));
}

export async function writePropertyToSheet(
  userId: string,
  property: Omit<SheetProperty, 'id'>,
  spreadsheetId: string
): Promise<void> {
  const sheets = await getUncachableGoogleSheetClient(userId);

  const properties = await readPropertiesFromSheet(userId, spreadsheetId);
  const nextId = String(properties.length + 1);

  const values = [[
    nextId,
    property.address,
    property.tenant,
    property.contractDate,
    property.rentAmount,
    property.paymentDueDate,
    property.paymentStatus,
    property.lastPaymentDate || '',
    property.notes || '',
  ]];

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Объекты!A:I',
    valueInputOption: 'RAW',
    requestBody: { values },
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
