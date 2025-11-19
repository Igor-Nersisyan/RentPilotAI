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
    q: "mimeType='application/vnd.google-apps.spreadsheet'",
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
