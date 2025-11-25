# AI-Управляющий арендой помещений

## Overview

The AI-powered Property Rental Management system is a comprehensive solution designed to streamline operations for landlords and property managers. Its primary purpose is to provide a comprehensive dashboard with real-time analytics, currency conversion, robust data export capabilities (Excel, PDF, CSV), and seamless bidirectional integration with Google Sheets. The project aims to reduce manual effort, improve record-keeping accuracy, and deliver actionable insights into property performance, ultimately enhancing efficiency and profitability in property management.

## Recent Changes

**Date: 2025-11-25 (COMPLETE CUSTOM FIELDS SOLUTION - 3 Issues Fixed)**

### Issue 1: Document Processing Ignoring Custom Fields (FIXED)
**Problem**: When loading contracts from images/scans, AI only extracted 5 basic fields, ignoring custom fields. Area would be put in notes instead of "Площадь (м²)".

**Solution**:
- Modified `processDocumentWithAI()` in `openai-client.ts` to accept `fieldMapping` parameter
- AI now knows all custom fields and extracts them into `customFields` object
- Updated document handler in `routes.ts` to pass fieldMapping and extract customFields

### Issue 2: Word Documents Not Extracting Custom Fields or Notes (FIXED)  
**Problem**: Word documents were processed through `processTextWithAI()` which lacked custom field support.

**Solution**:
- Enhanced `processTextWithAI()` AI prompt to include explicit instructions for custom fields
- Added formatting examples showing WRONG (top-level) vs CORRECT (in customFields) approaches
- Handlers now auto-detect and migrate top-level custom fields to customFields object

### Issue 3: Custom Field Updates Breaking with Data Structure Mismatch (PREVIOUSLY FIXED)
**Problem**: The `update_field` action created top-level properties instead of wrapping custom fields in `customFields` object.

**Solution**:
- Added logic to `update_field` handler (lines 1275-1289) to differentiate standard vs custom fields
- Custom fields are wrapped in `customFields` object before sending to update function

### Issue 4: Batch and Single Add Operations Ignoring Custom Fields (FIXED)
**Problem**: `add_property` and `batch_add_property` handlers didn't extract/process custom fields.

**Solution**:
- Modified `add_property` handler (lines 1140-1177) to:
  - Extract any top-level custom fields (fallback handling for AI formatting issues)
  - Merge them into `customFields` object
  - Log detected custom fields for debugging
- Same fix applied to `batch_add_property` handler (lines 1097-1138)

### Issue 5: Notes Field Not Being Extracted from Documents (FIXED)
**Problem**: AI prompts didn't include `notes` field in add_property examples, so AI never extracted notes from documents.

**Solution**:
- Added explicit example showing `notes` field in `add_property` response format (line 253)
- Added instructions explaining that `notes` is for any additional info from document
- AI now knows to extract and include notes when adding new properties

### Issue 6: pdfjs-dist DOMMatrix Error Breaking Deployment (FIXED)
**Problem**: Deployment failed with "ReferenceError: DOMMatrix is not defined" - pdfjs-dist was using browser build instead of Node.js legacy build.

**Solution**:
- Changed import in `server/pdf-helper.ts` from `pdfjs-dist/build/pdf.mjs` to `pdfjs-dist/legacy/build/pdf.mjs`
- Legacy build is Node.js compatible and doesn't require browser APIs (DOMMatrix, canvas, etc.)

### Issue 7: Custom Columns Created in UI Cannot Be Updated + UI/Agent Mismatch (FIXED)
**Problem**: When user created "Колонка" through UI, she couldn't update it. Column was added to Google Sheets but:
- UI updates used old `readPropertiesFromSheet` from google-sheets.ts (hardcoded range A2:I)
- Custom columns beyond column I weren't read or updated
- Data mapping didn't recognize dynamically added columns

**Solution**:
1. **Updated `readPropertiesFromSheet()` in google-sheets.ts**:
   - Made it dynamic - now reads ALL columns based on actual headers
   - Added fieldMapping parameter to properly map columns to field names
   - Handles custom fields and wraps them in customFields object

2. **Updated `writePropertyToSheet()` in google-sheets.ts**:
   - Made it dynamic - writes all columns matching header count
   - Properly handles custom fields using fieldMapping

3. **Fixed PUT /api/properties/:id endpoint in routes.ts**:
   - Replaced old functions with `readPropertiesWithMapping()` and `updatePropertyWithMapping()`
   - These functions already support field mapping and custom fields
   - Now properly validates field mapping before updates

4. **Enhanced AI Prompts in openai-client.ts**:
   - Added examples showing how to update dynamic custom fields
   - Example: if user created "Колонка", AI knows to use field: "Колонка"
   - Supports ANY field name that exists in spreadsheet

5. **Fixed Agent/UI Column Naming - Removed All Prefixes**:
   - **UI now creates**: `Колонка` (NOT `custom_Колонка`)
   - **Agent now creates**: `Колонка` (NOT `custom_Колонка`)
   - **Field mapping**: `"Колонка": "Колонка"` (no prefixes anywhere)
   - Both UI and Agent now work identically - NO prefixes at all

**Files Modified**: 
- `server/google-sheets.ts` (made readPropertiesFromSheet and writePropertyToSheet dynamic)
- `server/routes.ts` (fixed PUT endpoint + agent add_column to use custom_ prefix like UI)
- `server/openai-client.ts` (added AI prompt examples for dynamic fields)
- `server/pdf-helper.ts` (switched to legacy pdfjs build)

**Impact**: 
✅ AI can extract custom fields from contracts (all document types: PDF, Word, docx)
✅ Custom fields are properly saved to Google Sheets
✅ Custom fields can be updated through commands AND through UI
✅ Dynamically created columns work perfectly in both directions
✅ Notes are extracted from documents
✅ Deployment no longer crashes with DOMMatrix error
✅ PDF processing works in Node.js environment
✅ **Agent can update any column created by user through UI**
✅ **UI and Agent create columns with IDENTICAL naming (no custom_ prefix)**

## User Preferences

- I prefer simple language.
- I want iterative development.
- Ask before making major changes.
- I prefer detailed explanations.
- Do not make changes to the folder Z.
- Do not make changes to the file Y.

## System Architecture

The system employs a modern full-stack architecture with a clear separation between frontend and backend components.

### UI/UX Decisions

- **Design System**: Utilizes Shadcn UI with Tailwind CSS for a consistent, modern aesthetic, supporting both dark and light themes.
- **Color Scheme**: A green primary color (#1a7f1f) is used throughout the application for branding.
- **Branding**: The application is branded as "Умный помощник" (Smart Assistant).
- **User Flow**: Designed for intuitive interaction, focusing on property management, payment tracking, and analytics visualization.

### Technical Implementations

- **Frontend**: Developed with React and TypeScript, leveraging Wouter for routing and TanStack Query for efficient data management.
- **Backend**: Built on Node.js and Express, responsible for API request handling and integration with Google Sheets via Replit Connectors.
- **Data Storage**: PostgreSQL with Drizzle ORM is used for storing user settings and OAuth tokens. Google Sheets serves as the primary data store for rental property information, with custom fields pulled directly from sheet headers.
- **File Management**: Export functionalities include jsPDF for PDF reports, XLSX for formatted Excel files, and native CSV generation.
- **OAuth**: Google Sheets integration is managed securely and automatically via Replit's built-in Google Sheets Connectors.
- **Feature Specifications**:
    - **Google Sheets Data Structure**: Syncs with a "Properties" Google Sheet, defining standard columns (address, tenant, contract date, rent amount, payment due date, payment status, last payment, notes) and dynamically identifying custom fields from sheet headers.
    - **Custom Fields**: Supports text, number, date, and money types. Money fields feature automatic, real-time currency conversion across the entire application.
    - **Real-time Conversion**: All currency conversions utilize live exchange rates.
    - **Agent Capabilities**: The AI agent can perform all UI operations, including navigation, property CRUD operations (create, read, update, delete) with all field types, search/filter/sort, bulk actions, custom field management, data export, currency settings, notification configuration, and detailed property viewing. The agent also supports batch operations and intelligent field type determination for new columns.
    - **Field Type Determination**: The AI agent determines field types in two scenarios:
      1. **When adding custom fields via text command**: Agent uses explicit instructions in prompt to analyze field name and select appropriate type
      2. **When importing Excel**: Agent analyzes both field name AND sample data (first 3 rows) to determine correct type
      - **Money**: Fields containing "тариф", "цена", "стоимость", "оплата", "платёж", "коммунальн", "холод", "горяч", "электро", "доход", "расход"
      - **Number**: Fields containing "площадь", "количество", "жильцы", "этаж", "комнат", "процент", "уровень", "место"
      - **Date**: Fields containing "дата", "проверк", "осмотр", "контроль", "поверк", "регистр", "срок"
      - **Text**: Default type for fields that don't match above patterns

## External Dependencies

-   **Google Sheets API**: Utilized for bidirectional synchronization of rental property data through Replit Connectors.
-   **PostgreSQL**: Employed for persistent storage of user settings and application-specific metadata.
-   **jsPDF & html2canvas**: Libraries critical for generating PDF reports.
-   **XLSX library**: Used for creating formatted Excel files.
-   **Lucide React**: Provides a comprehensive set of icons for the user interface.

## Deployment Notes

### Production Database Setup
When deploying to production on a custom server:

1. **Session Table**: The application requires a PostgreSQL `session` table for storing user sessions in production mode. This table is automatically created on startup, but if you encounter "relation 'session' does not exist" errors, you can manually create it:

```sql
CREATE TABLE IF NOT EXISTS session (
  sid varchar NOT NULL COLLATE "default",
  sess json NOT NULL,
  expire timestamp(6) NOT NULL,
  PRIMARY KEY (sid)
);
```

2. **Environment Variables Required**:
   - `DATABASE_URL`: PostgreSQL connection string (required for production)
   - `SESSION_SECRET`: Secret key for session encryption (defaults to dev secret, change in production)
   - `NODE_ENV`: Set to "production" to enable PostgreSQL session store

3. **Database Initialization**: Required tables are created automatically:
   - `user_settings`: Stores spreadsheet connections, custom field mappings, and OAuth tokens
   - `app_settings`: Stores user preferences (currency, date format, notifications)
   - `session`: Stores user session data (created automatically in production mode)