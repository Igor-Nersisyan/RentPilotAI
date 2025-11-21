// Google Sheets integration using Replit connector
import { google } from 'googleapis';

let connectionSettings: any;

export async function getAccessToken() {
  console.log(`[Connectors] Getting access token...`);
  
  if (connectionSettings && connectionSettings.settings?.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    console.log(`[Connectors] Using cached token (not expired)`);
    return connectionSettings.settings.access_token;
  }

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY 
    ? 'repl ' + process.env.REPL_IDENTITY 
    : process.env.WEB_REPL_RENEWAL 
    ? 'depl ' + process.env.WEB_REPL_RENEWAL 
    : null;

  console.log(`[Connectors] hostname=${hostname}, hasToken=${!!xReplitToken}`);

  if (!xReplitToken && !hostname) {
    throw new Error('❌ Replit environment variables missing. Please authorize Google Sheets in Replit integrations panel first.');
  }

  const connectorUrl = `https://${hostname}/api/v2/connection?include_secrets=true&connector_names=google-sheet`;
  console.log(`[Connectors] Fetching from: ${connectorUrl}`);
  
  try {
    const response = await fetch(connectorUrl, {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken || ''
      }
    });
    
    console.log(`[Connectors] Response status: ${response.status}`);
    const data = await response.json();
    console.log(`[Connectors] Response data items count: ${data.items?.length || 0}`);
    
    connectionSettings = data.items?.[0];

    const accessToken = connectionSettings?.settings?.access_token || connectionSettings?.settings?.oauth?.credentials?.access_token;
    
    console.log(`[Connectors] Has accessToken: ${!!accessToken}`);
    console.log(`[Connectors] connectionSettings keys: ${connectionSettings ? Object.keys(connectionSettings).join(', ') : 'null'}`);

    if (!connectionSettings || !accessToken) {
      throw new Error('❌ Google Sheets not authorized. Please click the button to authorize Google Sheets in the Replit integrations panel.');
    }
    
    console.log(`✅ [Connectors] Got access token successfully`);
    return accessToken;
  } catch (error: any) {
    console.error(`❌ [Connectors] Error fetching credentials:`, error.message);
    throw new Error(`Failed to get Google Sheets credentials: ${error.message}`);
  }
}

// WARNING: Never cache this client.
// Access tokens expire, so a new client must be created each time.
// Always call this function again to get a fresh client.
export async function getUncachableGoogleSheetClient() {
  const accessToken = await getAccessToken();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({
    access_token: accessToken
  });

  return google.sheets({ version: 'v4', auth: oauth2Client });
}

// Get Drive API client with the same auth mechanism as Sheets
export async function getUncachableDriveClient() {
  const accessToken = await getAccessToken();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({
    access_token: accessToken
  });

  return google.drive({ version: 'v3', auth: oauth2Client });
}

// Default spreadsheet ID - can be overridden via environment variable
const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID || '';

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

export async function readPropertiesFromSheet(spreadsheetId: string = SPREADSHEET_ID): Promise<SheetProperty[]> {
  const sheets = await getUncachableGoogleSheetClient();

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!A2:I', // Reading from row 2 onwards (skipping headers)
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
  property: Omit<SheetProperty, 'id'>,
  spreadsheetId: string = SPREADSHEET_ID
): Promise<void> {
  const sheets = await getUncachableGoogleSheetClient();

  // Get current data to find next ID
  const properties = await readPropertiesFromSheet(spreadsheetId);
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
  rowIndex: number,
  property: Partial<SheetProperty>,
  spreadsheetId: string = SPREADSHEET_ID,
  fieldMapping?: Record<string, string>
): Promise<void> {
  const sheets = await getUncachableGoogleSheetClient();

  // Get header row to determine column mapping
  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Объекты!1:1',
  });

  const headers = headerResponse.data.values?.[0] || [];

  // Read current row
  const currentData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `Объекты!${rowIndex + 2}:${rowIndex + 2}`,
  });

  const currentRow = currentData.data.values?.[0] || [];

  // Create mapping from property fields to column indices
  const reverseMapping: Record<string, number> = {};

  if (fieldMapping) {
    Object.entries(fieldMapping).forEach(([sheetHeader, propertyField]) => {
      const columnIndex = headers.indexOf(sheetHeader);
      if (columnIndex !== -1) {
        // Remove 'custom_' prefix if present
        const cleanField = propertyField.startsWith('custom_') 
          ? propertyField.substring(7) 
          : propertyField;
        reverseMapping[cleanField] = columnIndex;
      }
    });
  }

  // Build updated row based on current data
  const updatedRow = [...currentRow];

  // Update each field if provided
  Object.entries(property).forEach(([key, value]) => {
    const columnIndex = reverseMapping[key];
    if (columnIndex !== undefined && value !== undefined) {
      updatedRow[columnIndex] = value;
    }
  });

  // Ensure row has enough columns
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