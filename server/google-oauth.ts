import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.readonly",
];

export function getOAuth2Client(redirectUri?: string): OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET должны быть установлены");
  }

  // Determine base URL based on Replit environment
  let baseUrl: string;
  
  if (process.env.REPLIT_DEV_DOMAIN) {
    // Development mode - use Replit dev domain
    baseUrl = `https://${process.env.REPLIT_DEV_DOMAIN}`;
  } else if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
    // Legacy Replit URL format
    baseUrl = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
  } else {
    // Local development
    baseUrl = "http://localhost:5000";
  }

  const callbackUri = redirectUri || `${baseUrl}/api/google-sheets/callback`;

  console.log(`[OAuth] Using redirect URI: ${callbackUri}`);

  return new google.auth.OAuth2(clientId, clientSecret, callbackUri);
}

export function getAuthUrl(userId: string): string {
  const oauth2Client = getOAuth2Client();

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    state: userId,
    prompt: "consent",
  });
}

export async function getTokensFromCode(code: string) {
  const oauth2Client = getOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);
  return tokens;
}

export async function refreshAccessToken(refreshToken: string) {
  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const { credentials } = await oauth2Client.refreshAccessToken();
  return credentials;
}

export async function listSpreadsheets(accessToken: string) {
  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });

  const drive = google.drive({ version: "v3", auth: oauth2Client });

  const response = await drive.files.list({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    fields: "files(id, name, webViewLink)",
    pageSize: 100,
    orderBy: "modifiedTime desc",
  });

  return (
    response.data.files?.map((file) => ({
      id: file.id!,
      name: file.name!,
      url: file.webViewLink!,
    })) || []
  );
}

export async function getSheetsClient(accessToken: string, refreshToken?: string) {
  const oauth2Client = getOAuth2Client();

  if (refreshToken) {
    oauth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
  } else {
    oauth2Client.setCredentials({ access_token: accessToken });
  }

  return google.sheets({ version: "v4", auth: oauth2Client });
}

export async function getSheetHeaders(accessToken: string, spreadsheetId: string): Promise<string[]> {
  const sheets = await getSheetsClient(accessToken);

  // Try to get the first sheet's headers (first row, up to column Z)
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers = response.data.values?.[0] || [];
  return headers.filter((h: string) => h && h.trim().length > 0);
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
  customFields?: Record<string, any>; // Dynamic custom fields
}

export type FieldMapping = Record<string, string>;

/**
 * Read properties from Google Sheets with dynamic field mapping
 * @param accessToken - OAuth access token
 * @param spreadsheetId - ID of the spreadsheet
 * @param fieldMapping - Mapping from sheet headers to canonical field names
 */
export async function readPropertiesWithMapping(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: FieldMapping
): Promise<SheetProperty[]> {
  const sheets = await getSheetsClient(accessToken);

  // Read headers from first row
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers: string[] = headersResponse.data.values?.[0] || [];

  // Create reverse mapping: canonical field -> column index
  const canonicalToIndex: Record<string, number> = {};
  Object.entries(fieldMapping).forEach(([sheetHeader, canonicalField]) => {
    const index = headers.findIndex((h) => h === sheetHeader);
    if (index !== -1) {
      canonicalToIndex[canonicalField] = index;
    }
  });

  // Read data rows (from row 2 onwards)
  const dataResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A2:Z",
  });

  const rows = dataResponse.data.values || [];

  return rows.map((row, index) => {
    // Helper function to get value by canonical field name
    const getValue = (field: string, defaultValue: any = "") => {
      const colIndex = canonicalToIndex[field];
      return colIndex !== undefined ? (row[colIndex] || defaultValue) : defaultValue;
    };

    // Collect custom fields (those starting with "custom_")
    const customFields: Record<string, any> = {};
    Object.entries(canonicalToIndex).forEach(([canonicalField, colIndex]) => {
      if (canonicalField.startsWith("custom_")) {
        const customFieldName = canonicalField.replace("custom_", "");
        customFields[customFieldName] = row[colIndex] || "";
      }
    });

    return {
      id: getValue("id", String(index + 1)),
      address: getValue("address", ""),
      tenant: getValue("tenant", ""),
      contractDate: getValue("contractDate", ""),
      rentAmount: parseFloat(getValue("rentAmount", "0")) || 0,
      paymentDueDate: getValue("paymentDueDate", ""),
      paymentStatus: getValue("paymentStatus", "pending"),
      lastPaymentDate: getValue("lastPaymentDate") || undefined,
      notes: getValue("notes") || undefined,
      customFields: Object.keys(customFields).length > 0 ? customFields : undefined,
    };
  });
}

/**
 * Write a new property to Google Sheets with dynamic field mapping
 */
export async function writePropertyWithMapping(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: FieldMapping,
  property: Omit<SheetProperty, "id">
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Read headers to determine column order
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers: string[] = headersResponse.data.values?.[0] || [];

  // Create reverse mapping: canonical field -> column index
  const canonicalToIndex: Record<string, number> = {};
  Object.entries(fieldMapping).forEach(([sheetHeader, canonicalField]) => {
    const index = headers.findIndex((h) => h === sheetHeader);
    if (index !== -1) {
      canonicalToIndex[canonicalField] = index;
    }
  });

  // Get current data to find next ID
  const properties = await readPropertiesWithMapping(accessToken, spreadsheetId, fieldMapping);
  const nextId = String(properties.length + 1);

  // Create row array matching column order
  const row: any[] = new Array(headers.length).fill("");

  // Set values based on mapping
  const setValueAt = (field: string, value: any) => {
    const colIndex = canonicalToIndex[field];
    if (colIndex !== undefined) {
      row[colIndex] = value;
    }
  };

  setValueAt("id", nextId);
  setValueAt("address", property.address || "");
  setValueAt("tenant", property.tenant || "");
  setValueAt("contractDate", property.contractDate || "");
  setValueAt("rentAmount", property.rentAmount || 0);
  setValueAt("paymentDueDate", property.paymentDueDate || "");
  setValueAt("paymentStatus", property.paymentStatus || "pending");
  setValueAt("lastPaymentDate", property.lastPaymentDate || "");
  setValueAt("notes", property.notes || "");

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "A:Z",
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  });
}

/**
 * Update an existing property in Google Sheets with dynamic field mapping
 */
export async function updatePropertyWithMapping(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: FieldMapping,
  rowIndex: number,
  property: Partial<SheetProperty>
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Read headers to determine column order
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers: string[] = headersResponse.data.values?.[0] || [];

  // Create reverse mapping: canonical field -> column index
  const canonicalToIndex: Record<string, number> = {};
  Object.entries(fieldMapping).forEach(([sheetHeader, canonicalField]) => {
    const index = headers.findIndex((h) => h === sheetHeader);
    if (index !== -1) {
      canonicalToIndex[canonicalField] = index;
    }
  });

  // Read current row
  const currentData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `A${rowIndex + 2}:Z${rowIndex + 2}`,
  });

  const currentRow = currentData.data.values?.[0] || [];
  const updatedRow = [...currentRow];

  // Update values based on mapping
  const updateValueAt = (field: string, value: any) => {
    const colIndex = canonicalToIndex[field];
    if (colIndex !== undefined && value !== undefined) {
      updatedRow[colIndex] = value;
    }
  };

  updateValueAt("id", property.id);
  updateValueAt("address", property.address);
  updateValueAt("tenant", property.tenant);
  updateValueAt("contractDate", property.contractDate);
  updateValueAt("rentAmount", property.rentAmount);
  updateValueAt("paymentDueDate", property.paymentDueDate);
  updateValueAt("paymentStatus", property.paymentStatus);
  updateValueAt("lastPaymentDate", property.lastPaymentDate);
  updateValueAt("notes", property.notes);

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `A${rowIndex + 2}:Z${rowIndex + 2}`,
    valueInputOption: "RAW",
    requestBody: { values: [updatedRow] },
  });
}

/**
 * Delete a property from Google Sheets with dynamic field mapping
 */
export async function addColumnToSheet(
  accessToken: string,
  spreadsheetId: string,
  columnName: string,
  afterColumn?: string
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);
  
  // Get current headers to find the position
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'A1:Z1',
  });
  
  const currentHeaders = headersResponse.data.values?.[0] || [];
  const columnIndex = afterColumn 
    ? currentHeaders.indexOf(afterColumn) + 1 
    : currentHeaders.length;
  
  // Get sheet metadata for column insertion
  const sheetMetadata = await sheets.spreadsheets.get({ spreadsheetId });
  const sheetId = sheetMetadata.data.sheets?.[0]?.properties?.sheetId;
  
  if (sheetId === undefined) {
    throw new Error('Sheet ID не найден');
  }
  
  // Insert a new column using batchUpdate
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId,
              dimension: 'COLUMNS',
              startIndex: columnIndex,
              endIndex: columnIndex + 1,
            },
          },
        },
      ],
    },
  });
  
  // Add the column header
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${String.fromCharCode(65 + columnIndex)}1`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [[columnName]],
    },
  });aders],
    },
  });
}

export async function getSheetHeaders(
  accessToken: string,
  spreadsheetId: string
): Promise<string[]> {
  const sheets = await getSheetsClient(accessToken);
  
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'A1:Z1',
  });
  
  return headersResponse.data.values?.[0] || [];
}

export async function deleteColumnFromSheet(
  accessToken: string,
  spreadsheetId: string,
  columnName: string
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);
  
  // Get current headers to find the column index
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'A1:Z1',
  });
  
  const currentHeaders = headersResponse.data.values?.[0] || [];
  const columnIndex = currentHeaders.indexOf(columnName);
  
  if (columnIndex === -1) {
    throw new Error(`Колонка "${columnName}" не найдена`);
  }
  
  // Get sheet ID
  const sheetMetadata = await sheets.spreadsheets.get({ spreadsheetId });
  const sheetId = sheetMetadata.data.sheets?.[0]?.properties?.sheetId;
  
  if (sheetId === undefined) {
    throw new Error('Sheet ID не найден');
  }
  
  // Delete the column using batchUpdate
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'COLUMNS',
              startIndex: columnIndex,
              endIndex: columnIndex + 1,
            },
          },
        },
      ],
    },
  });
}

export async function deletePropertyWithMapping(
  accessToken: string,
  spreadsheetId: string,
  rowIndex: number
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Get the spreadsheet metadata to find the correct sheetId
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId,
  });

  // Get the first sheet's ID (or you could make this configurable)
  const sheetId = metadata.data.sheets?.[0]?.properties?.sheetId;

  if (sheetId === undefined) {
    throw new Error("Не удалось найти лист в таблице");
  }

  // Delete the row (rowIndex + 2 because of 1-based indexing and header row)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "ROWS",
              startIndex: rowIndex + 1, // +1 for header row
              endIndex: rowIndex + 2, // +2 to delete one row
            },
          },
        },
      ],
    },
  });
}

export async function createTemplateSpreadsheet(accessToken: string): Promise<{ id: string; name: string; url: string }> {
  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });

  const sheets = google.sheets({ version: "v4", auth: oauth2Client });

  const templateHeaders = [
    "ID",
    "Адрес",
    "Арендатор",
    "Дата договора",
    "Сумма аренды",
    "Дата оплаты",
    "Статус оплаты",
    "Последняя оплата",
    "Примечания",
  ];

  const response = await sheets.spreadsheets.create({
    requestBody: {
      properties: {
        title: `Аренда помещений - ${new Date().toLocaleDateString("ru-RU")}`,
      },
      sheets: [
        {
          properties: {
            title: "Properties",
          },
          data: [
            {
              rowData: [
                {
                  values: templateHeaders.map((header) => ({
                    userEnteredValue: { stringValue: header },
                    userEnteredFormat: {
                      textFormat: { bold: true },
                      backgroundColor: { red: 0.9, green: 0.9, blue: 0.9 },
                    },
                  })),
                },
              ],
            },
          ],
        },
      ],
    },
  });

  const spreadsheetId = response.data.spreadsheetId!;
  const spreadsheetUrl = response.data.spreadsheetUrl!;
  const spreadsheetTitle = response.data.properties?.title || "Аренда помещений";

  return {
    id: spreadsheetId,
    name: spreadsheetTitle,
    url: spreadsheetUrl,
  };
}
