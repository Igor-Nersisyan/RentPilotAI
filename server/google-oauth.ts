import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { buildCanonicalToIndex } from "@shared/columnResolver";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive", // Full Drive access (needed for delete operations)
];

// Simple in-memory cache to prevent quota exhaustion
interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheEntry<any>>();
const CACHE_TTL = 60000; // 60 seconds cache (was 5 seconds - too short!)

// Promise deduplication to prevent simultaneous identical requests
const pendingRequests = new Map<string, Promise<any>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  
  const age = Date.now() - entry.timestamp;
  if (age > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  
  return entry.data as T;
}

function setCache<T>(key: string, data: T): void {
  cache.set(key, { data, timestamp: Date.now() });
}

// Clear cache for a specific spreadsheet
export function clearCacheForSpreadsheet(spreadsheetId: string): void {
  let cleared = 0;
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
      cleared++;
    }
  });
  console.log(`[Cache] Cleared ${cleared} cache entries for ${spreadsheetId}`);
}

// Wrapper to deduplicate simultaneous identical requests
async function withDeduplication<T>(
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  // Check if there's already a pending request for this key
  const pending = pendingRequests.get(key);
  if (pending) {
    console.log(`[Dedup] Waiting for pending request: ${key}`);
    return pending;
  }

  // Start a new request
  console.log(`[Dedup] Starting new request: ${key}`);
  const promise = fn().finally(() => {
    // Clean up after the request completes
    pendingRequests.delete(key);
  });

  pendingRequests.set(key, promise);
  return promise;
}

export function getOAuth2Client(redirectUri?: string): OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET должны быть установлены");
  }

  // Determine base URL based on Replit environment
  let baseUrl: string;

  if (process.env.REPLIT_DOMAINS) {
    // Check if we have a production domain (.replit.app)
    const domains = process.env.REPLIT_DOMAINS.split(',').map(d => d.trim());
    console.log(`[OAuth] Available domains: ${domains.join(', ')}`);
    
    // PRIORITY 1: Production domain (.replit.app) - most important for published apps
    const productionDomain = domains.find(d => d.includes('.replit.app'));
    if (productionDomain) {
      baseUrl = `https://${productionDomain}`;
      console.log(`[OAuth] ✓ Using PRODUCTION domain: ${productionDomain}`);
    } 
    // PRIORITY 2: Preview/dev domain (.janeway.replit.dev)
    else {
      const previewDomain = domains.find(d => d.includes('.janeway.replit.dev') || d.includes('.replit.dev'));
      if (previewDomain) {
        baseUrl = `https://${previewDomain}`;
        console.log(`[OAuth] ✓ Using PREVIEW domain: ${previewDomain}`);
      } 
      // PRIORITY 3: Fallback to REPLIT_DEV_DOMAIN env var
      else if (process.env.REPLIT_DEV_DOMAIN) {
        baseUrl = `https://${process.env.REPLIT_DEV_DOMAIN}`;
        console.log(`[OAuth] ✓ Using REPLIT_DEV_DOMAIN: ${process.env.REPLIT_DEV_DOMAIN}`);
      } 
      // PRIORITY 4: Legacy format
      else if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
        baseUrl = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
        console.log(`[OAuth] ✓ Using legacy Replit URL format`);
      }
      // PRIORITY 5: Fallback to first domain
      else {
        baseUrl = `https://${domains[0]}`;
        console.log(`[OAuth] ✓ Using fallback first domain: ${domains[0]}`);
      }
    }
  } else if (process.env.REPLIT_DEV_DOMAIN) {
    // Development mode - use Replit dev domain
    baseUrl = `https://${process.env.REPLIT_DEV_DOMAIN}`;
    console.log(`[OAuth] ✓ Using REPLIT_DEV_DOMAIN: ${process.env.REPLIT_DEV_DOMAIN}`);
  } else if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
    // Legacy Replit URL format
    baseUrl = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
    console.log(`[OAuth] ✓ Using legacy format`);
  } else {
    // Local development
    baseUrl = "http://localhost:5000";
    console.log(`[OAuth] ✓ Using localhost (local development)`);
  }

  const callbackUri = redirectUri || `${baseUrl}/api/google-sheets/callback`;

  console.log(`[OAuth] FINAL redirect URI: ${callbackUri}`);

  return new google.auth.OAuth2(clientId, clientSecret, callbackUri);
}

export function getAuthUrl(userId: string): string {
  const oauth2Client = getOAuth2Client();

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    state: userId,
    // CRITICAL: Force Google to show account selector AND consent screen every time
    // This prevents auto-authorization with cached previous account
    prompt: "select_account consent",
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
  const cacheKey = `headers:${spreadsheetId}`;
  const cached = getCached<string[]>(cacheKey);
  if (cached) {
    console.log(`[Cache] Using cached headers for ${spreadsheetId}`);
    return cached;
  }

  // Use deduplication to prevent simultaneous identical requests
  return withDeduplication(cacheKey, async () => {
    // Double-check cache in case another request completed while waiting
    const cachedAgain = getCached<string[]>(cacheKey);
    if (cachedAgain) {
      console.log(`[Cache] Using cached headers from dedup for ${spreadsheetId}`);
      return cachedAgain;
    }

    const sheets = await getSheetsClient(accessToken);

    // Try to get the first sheet's headers (first row, up to column Z)
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "A1:Z1",
    });

    const headers = response.data.values?.[0] || [];
    const filtered = headers.filter((h: string) => h && h.trim().length > 0);
    
    setCache(cacheKey, filtered);
    return filtered;
  });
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
  const cacheKey = `properties:${spreadsheetId}:${JSON.stringify(fieldMapping)}`;
  const cached = getCached<SheetProperty[]>(cacheKey);
  if (cached) {
    console.log(`[Cache] Using cached properties for ${spreadsheetId}`);
    return cached;
  }

  // Use deduplication to prevent simultaneous identical requests
  return withDeduplication(cacheKey, async () => {
    // Double-check cache in case another request completed while waiting
    const cachedAgain = getCached<SheetProperty[]>(cacheKey);
    if (cachedAgain) {
      console.log(`[Cache] Using cached properties from dedup for ${spreadsheetId}`);
      return cachedAgain;
    }

    const sheets = await getSheetsClient(accessToken);

    // Convert column index to letter (A, B, C, ..., Z, AA, AB, etc.)
    const indexToColumnLetter = (index: number): string => {
      let letter = '';
      while (index >= 0) {
        letter = String.fromCharCode(65 + (index % 26)) + letter;
        index = Math.floor(index / 26) - 1;
      }
      return letter;
    };

    // Read headers from first row
    const headersResponse = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "A1:ZZ1",
    });

    const headers: string[] = headersResponse.data.values?.[0] || [];
    console.log(`[Read Properties] Headers from sheet:`, headers);
    console.log(`[Read Properties] Field mapping:`, fieldMapping);

    // Use unified column resolver to handle both sheet labels and canonical names
    const canonicalToIndex = buildCanonicalToIndex(headers, fieldMapping);
    console.log(`[Read Properties] Canonical to index mapping:`, canonicalToIndex);

    // Determine the maximum column index we need to read
    // canonicalToIndex now contains arrays of indices (for duplicate columns)
    const maxColumnIndex = Math.max(
      ...Object.values(canonicalToIndex)
        .flat()
        .filter((v): v is number => typeof v === 'number'),
      headers.length - 1
    );
    const lastColumnLetter = indexToColumnLetter(maxColumnIndex);
    const dataRange = `A2:${lastColumnLetter}`;
    console.log(`[Read Properties] Data range:`, dataRange, `(columns A-${lastColumnLetter})`);

    // Read data rows (from row 2 onwards)
    const dataResponse = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: dataRange,
    });

    const rows = dataResponse.data.values || [];
    console.log(`[Read Properties] Number of rows:`, rows.length);
    if (rows.length > 0) {
      console.log(`[Read Properties] First row data:`, rows[0], `(${rows[0].length} values)`);
    }

    const result = rows.map((row, index) => {
      // Helper function to get value by canonical field name
      // If multiple columns map to same field (duplicates), merge them:
      // - Join non-empty values with space separator
      // - Prefer earlier columns (more important)
      const getValue = (field: string, defaultValue: any = "") => {
        const colIndices = canonicalToIndex[field];
        if (!colIndices || colIndices.length === 0) return defaultValue;
        
        // Collect all non-empty values from duplicate columns
        const values = colIndices
          .map(idx => row[idx])
          .filter(v => v && String(v).trim());
        
        // If multiple columns have data, combine them
        if (values.length > 0) {
          return values.join(" ") || defaultValue;
        }
        return defaultValue;
      };

      // Standard fields to exclude from custom fields
      const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);

      // Collect custom fields (all fields that are NOT standard fields)
      const customFields: Record<string, any> = {};
      
      // First: collect custom fields from canonicalToIndex
      Object.entries(canonicalToIndex).forEach(([canonicalField, colIndices]) => {
        if (!STANDARD_FIELDS.has(canonicalField)) {
          // For custom fields with duplicates, also merge them
          const values = colIndices
            .map(idx => row[idx])
            .filter(v => v && String(v).trim());
          customFields[canonicalField] = values.length > 0 ? values.join(" ") : "";
        }
      });

      // Second: also collect any columns that exist in headers but are not in canonicalToIndex mapping
      // This handles custom columns that were added but not included in fieldMapping
      const mappedIndices = new Set<number>();
      Object.values(canonicalToIndex).forEach(indices => {
        indices.forEach(idx => mappedIndices.add(idx));
      });

      headers.forEach((header, colIndex) => {
        // Skip if this column is already mapped or is a standard field name
        if (mappedIndices.has(colIndex) || STANDARD_FIELDS.has(header.toLowerCase())) return;
        
        // Skip empty headers and ID columns
        if (!header || header.toLowerCase() === 'id' || header.toLowerCase() === 'айди') return;
        
        // This is an unmapped custom column - include it
        const value = row[colIndex];
        if (value && String(value).trim()) {
          customFields[header] = value;
          console.log(`[Read Properties] Found unmapped custom field "${header}" at column ${colIndex}`);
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

    setCache(cacheKey, result);
    return result;
  });
}

/**
 * Batch write multiple properties to Google Sheets at once (much faster and atomic)
 */
export async function batchWritePropertiesWithMapping(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: FieldMapping,
  properties: SheetProperty[]
): Promise<number> {
  if (properties.length === 0) return 0;

  const sheets = await getSheetsClient(accessToken);

  // Read headers to determine column order
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers: string[] = headersResponse.data.values?.[0] || [];

  // Use unified column resolver to handle both sheet labels and canonical names
  const canonicalToIndex = buildCanonicalToIndex(headers, fieldMapping);

  // Prepare all rows
  const rows: any[][] = [];
  
  for (const property of properties) {
    const row: any[] = new Array(headers.length).fill("");

    // Set values based on mapping
    // If multiple columns map to same field (duplicates), write to ALL of them
    const setValueAt = (field: string, value: any) => {
      const colIndices = canonicalToIndex[field];
      if (colIndices && colIndices.length > 0) {
        // Write value to all duplicate columns
        colIndices.forEach(idx => {
          row[idx] = value;
        });
      }
    };

    setValueAt("id", property.id);
    setValueAt("address", property.address || "");
    setValueAt("tenant", property.tenant || "");
    setValueAt("contractDate", property.contractDate || "");
    setValueAt("rentAmount", property.rentAmount || 0);
    setValueAt("paymentDueDate", property.paymentDueDate || "");
    setValueAt("paymentStatus", property.paymentStatus || "pending");
    setValueAt("lastPaymentDate", property.lastPaymentDate || "");
    setValueAt("notes", property.notes || "");

    // Set custom fields
    if (property.customFields) {
      Object.entries(property.customFields).forEach(([customFieldName, value]) => {
        // First try to set via canonical mapping
        const colIndices = canonicalToIndex[customFieldName];
        if (colIndices && colIndices.length > 0) {
          // Found in mapping
          colIndices.forEach(idx => {
            row[idx] = value;
          });
        } else {
          // Try to find column by direct name match
          const directIndex = headers.indexOf(customFieldName);
          if (directIndex !== -1) {
            row[directIndex] = value;
          }
        }
      });
    }

    rows.push(row);
  }

  // Log first row to verify data is present
  if (rows.length > 0) {
    console.log(`[Batch Write] First row sample:`, rows[0]);
  }

  // Batch append all rows at once
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "A:Z",
    valueInputOption: "RAW",
    requestBody: { values: rows },
  });

  console.log(`[Batch Write] Successfully appended ${rows.length} rows to Google Sheets`);
  return rows.length;
}

/**
 * Write a new property to Google Sheets with dynamic field mapping (direct write with ID already set)
 */
export async function writePropertyDirectWithMapping(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: FieldMapping,
  property: SheetProperty
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Read headers to determine column order
  const headersResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:Z1",
  });

  const headers: string[] = headersResponse.data.values?.[0] || [];

  // Use unified column resolver to handle both sheet labels and canonical names
  const canonicalToIndex = buildCanonicalToIndex(headers, fieldMapping);

  // Create row array matching column order
  const row: any[] = new Array(headers.length).fill("");

  // Set values based on mapping
  // If multiple columns map to same field (duplicates), write to ALL of them
  const setValueAt = (field: string, value: any) => {
    const colIndices = canonicalToIndex[field];
    if (colIndices && colIndices.length > 0) {
      // Write value to all duplicate columns
      colIndices.forEach(idx => {
        row[idx] = value;
      });
    }
  };

  setValueAt("id", property.id);
  setValueAt("address", property.address || "");
  setValueAt("tenant", property.tenant || "");
  setValueAt("contractDate", property.contractDate || "");
  setValueAt("rentAmount", property.rentAmount || 0);
  setValueAt("paymentDueDate", property.paymentDueDate || "");
  setValueAt("paymentStatus", property.paymentStatus || "pending");
  setValueAt("lastPaymentDate", property.lastPaymentDate || "");
  setValueAt("notes", property.notes || "");

  // Set custom fields
  if (property.customFields) {
    Object.entries(property.customFields).forEach(([customFieldName, value]) => {
      // First try to set via canonical mapping
      const colIndices = canonicalToIndex[customFieldName];
      if (colIndices && colIndices.length > 0) {
        // Found in mapping
        colIndices.forEach(idx => {
          row[idx] = value;
        });
      } else {
        // Try to find column by direct name match
        const directIndex = headers.indexOf(customFieldName);
        if (directIndex !== -1) {
          row[directIndex] = value;
        }
      }
    });
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "A:Z",
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  });

  // Note: Don't clear cache on each write during bulk import - will be cleared at the end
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

  // Use unified column resolver to handle both sheet labels and canonical names
  const canonicalToIndex = buildCanonicalToIndex(headers, fieldMapping);

  // Get current data to find next ID
  const properties = await readPropertiesWithMapping(accessToken, spreadsheetId, fieldMapping);
  const nextId = String(properties.length + 1);

  // Create row array matching column order
  const row: any[] = new Array(headers.length).fill("");

  // Set values based on mapping
  // If multiple columns map to same field (duplicates), write to ALL of them
  const setValueAt = (field: string, value: any) => {
    const colIndices = canonicalToIndex[field];
    if (colIndices && colIndices.length > 0) {
      // Write value to all duplicate columns
      colIndices.forEach(idx => {
        row[idx] = value;
      });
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

  // Set custom fields
  if (property.customFields) {
    Object.entries(property.customFields).forEach(([customFieldName, value]) => {
      // First try to set via canonical mapping
      const colIndices = canonicalToIndex[customFieldName];
      if (colIndices && colIndices.length > 0) {
        // Found in mapping
        colIndices.forEach(idx => {
          row[idx] = value;
        });
      } else {
        // Try to find column by direct name match
        const directIndex = headers.indexOf(customFieldName);
        if (directIndex !== -1) {
          row[directIndex] = value;
          console.log(`[Write] Set custom field "${customFieldName}" at direct column index ${directIndex}`);
        }
      }
    });
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "A:Z",
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  });

  // Invalidate cache after write
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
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

  // Use unified column resolver to handle both sheet labels and canonical names
  const canonicalToIndex = buildCanonicalToIndex(headers, fieldMapping);

  // Read current row
  const currentData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `A${rowIndex + 2}:Z${rowIndex + 2}`,
  });

  const currentRow = currentData.data.values?.[0] || [];
  const updatedRow = [...currentRow];

  // Update values based on mapping
  // If multiple columns map to same field (duplicates), update ALL of them
  const updateValueAt = (field: string, value: any) => {
    const colIndices = canonicalToIndex[field];
    if (colIndices && colIndices.length > 0 && value !== undefined) {
      // Update all duplicate columns with the same value
      colIndices.forEach(idx => {
        updatedRow[idx] = value;
      });
      return true;
    }
    return false;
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

  // Update custom fields
  if (property.customFields) {
    Object.entries(property.customFields).forEach(([customFieldName, value]) => {
      // First try to update via canonical mapping
      if (!updateValueAt(customFieldName, value)) {
        // If not found in mapping, try to find column by direct name match
        const directIndex = headers.indexOf(customFieldName);
        if (directIndex !== -1 && value !== undefined) {
          updatedRow[directIndex] = value;
          console.log(`[Update] Updated custom field "${customFieldName}" at direct column index ${directIndex}`);
        }
      }
    });
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `A${rowIndex + 2}:Z${rowIndex + 2}`,
    valueInputOption: "RAW",
    requestBody: { values: [updatedRow] },
  });

  // Invalidate cache after update
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
  });
}

/**
 * Delete a property from Google Sheets with dynamic field mapping
 */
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

  // Invalidate cache after delete
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
  });
}

/**
 * Add a new column to the spreadsheet
 */
export async function addColumnToSheet(
  accessToken: string,
  spreadsheetId: string,
  columnName: string
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Get current headers
  const headers = await getSheetHeaders(accessToken, spreadsheetId);

  // Check if column already exists
  if (headers.includes(columnName)) {
    console.log(`[Column] Column "${columnName}" already exists`);
    return;
  }

  // Get sheet metadata to find the sheetId
  const sheetMetadata = await sheets.spreadsheets.get({ spreadsheetId });
  const sheetId = sheetMetadata.data.sheets?.[0]?.properties?.sheetId;

  if (sheetId === undefined) {
    throw new Error('Sheet ID не найден');
  }

  // First, insert a new column at the end using batchUpdate
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId: sheetId,
              dimension: 'COLUMNS',
              startIndex: headers.length,
              endIndex: headers.length + 1,
            },
          },
        },
      ],
    },
  });

  // Then, set the header value for the new column
  // Convert column index to Excel letter (A, B, ..., Z, AA, AB, ...)
  const newColumnIndex = headers.length;
  let newColumnLetter = '';
  let temp = newColumnIndex;
  while (temp >= 0) {
    newColumnLetter = String.fromCharCode(65 + (temp % 26)) + newColumnLetter;
    temp = Math.floor(temp / 26) - 1;
    if (temp < 0) break;
  }
  
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${newColumnLetter}1`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [[columnName]],
    },
  });

  // Invalidate cache after adding column
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
  });

  console.log(`[Column] Added column "${columnName}" at position ${newColumnLetter}`);
}

/**
 * Delete a column from the spreadsheet
 */
export async function deleteColumnFromSheet(
  accessToken: string,
  spreadsheetId: string,
  columnName: string
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Get current headers
  const headers = await getSheetHeaders(accessToken, spreadsheetId);
  
  const columnIndex = headers.indexOf(columnName);

  if (columnIndex === -1) {
    throw new Error(`Колонка "${columnName}" не найдена`);
  }

  // Get sheet ID for batchUpdate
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
              sheetId: sheetId,
              dimension: 'COLUMNS',
              startIndex: columnIndex,
              endIndex: columnIndex + 1,
            },
          },
        },
      ],
    },
  });

  // Invalidate cache after deleting column
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
  });

  console.log(`[Column] Deleted column "${columnName}" at index ${columnIndex}`);
}

/**
 * Rename a column in the spreadsheet by updating its header
 */
export async function renameColumnInSheet(
  accessToken: string,
  spreadsheetId: string,
  oldColumnName: string,
  newColumnName: string
): Promise<void> {
  const sheets = await getSheetsClient(accessToken);

  // Get current headers
  const headers = await getSheetHeaders(accessToken, spreadsheetId);
  
  const columnIndex = headers.indexOf(oldColumnName);

  if (columnIndex === -1) {
    throw new Error(`Колонка "${oldColumnName}" не найдена`);
  }

  // Convert column index to Excel letter (A, B, ..., Z, AA, AB, ...)
  let columnLetter = '';
  let temp = columnIndex;
  while (temp >= 0) {
    columnLetter = String.fromCharCode(65 + (temp % 26)) + columnLetter;
    temp = Math.floor(temp / 26) - 1;
    if (temp < 0) break;
  }

  // Update the header value
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${columnLetter}1`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [[newColumnName]],
    },
  });

  // Invalidate cache after renaming column
  cache.forEach((_, key) => {
    if (key.includes(spreadsheetId)) {
      cache.delete(key);
    }
  });

  console.log(`[Column] Renamed column "${oldColumnName}" → "${newColumnName}"`);
}

/**
 * Extract custom fields from Google Sheet headers
 * Custom fields are ANY columns that don't map to standard fields (address, tenant, etc.)
 * This includes both old "custom_" prefixed fields AND new additional columns
 * Returns friendly field names and excludes system fields like ID
 */
export async function getCustomFieldsFromSheet(
  accessToken: string,
  spreadsheetId: string,
  fieldMapping: Record<string, string>
): Promise<Array<{ name: string; type: string }>> {
  const STANDARD_FIELDS = new Set(["id", "address", "tenant", "contractDate", "rentAmount", "paymentDueDate", "paymentStatus", "lastPaymentDate", "notes"]);
  
  // Get all canonical field names from the field mapping values (right side of mapping)
  const canonicalNames = Object.values(fieldMapping);
  
  // Custom fields are those that are NOT in the standard fields set
  // Remove duplicates to avoid listing the same custom field multiple times
  const customFieldNames = new Set(
    canonicalNames.filter(canonical => !STANDARD_FIELDS.has(canonical) && canonical !== "id")
  );
  
  // Convert to array for return
  const customFields = Array.from(customFieldNames);
  
  console.log(`[Custom Fields] Found ${customFields.length} custom fields: ${customFields.join(", ")}`);
  
  // Return custom fields with default type "text"
  return customFields.map(fieldName => ({
    name: fieldName.replace(/^custom_/, ""), // Remove "custom_" prefix if it exists (for legacy fields)
    type: "text"
  }));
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