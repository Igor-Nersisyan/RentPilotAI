# AI-Управляющий арендой помещений

## Overview

The AI-powered Property Rental Management system is a comprehensive solution for property rental management. Its main purpose is to streamline operations for landlords and property managers by providing a comprehensive dashboard with real-time analytics, currency conversion, data export capabilities, and seamless integration with Google Sheets. The project aims to reduce manual effort, improve accuracy in record-keeping, and provide actionable insights into property performance.

### Key Capabilities

- **Dashboard**: Provides an overview of property statistics with real-time currency conversion.
- **Property Management**: Add, edit, delete, search, filter, and sort properties with custom fields.
- **Google Sheets Integration**: Bidirectional synchronization with user's Google Sheets for data persistence.
- **Data Export**: Beautiful Excel (with formatting), PDF reports, and CSV exports.
- **Currency Conversion**: Real-time conversion across all pages (USD/RUB/EUR/GBP/JPY/CNY).
- **Custom Fields**: Support for text, number, date, and money types with full currency conversion support.

## Recent Changes

### November 23, 2025 (FINAL v4) - AUTO-DETECT FIELD MAPPING: Production Ready ✅

**FOUR CRITICAL FIXES COMPLETED**

**FIX #1: updateCustomFields error handling**
- ✅ Added `.returning()` + error checking (storage.ts)

**FIX #2: UX Message Bug - Toast showed wrong message**
- ✅ Changed columnExists to alreadyInCustomFields check (routes.ts)

**FIX #3: Persistence Logic - Old mappings stayed when switching tables**
- ✅ Clear old mappings when switching tables (routes.ts line 2357-2440)

**FIX #4: AI AGENT ALWAYS RE-MAPPED FIELDS** ← MAIN FIX
- ✅ **PROBLEM**: When user reconnected same table, AI agent forgot saved mappings, re-mapped everything from scratch
- ✅ **ROOT CAUSE**: No auto-detection of fieldMapping on table connection
- ✅ **SOLUTION**: Auto-detect field mapping from table headers using pattern matching
- ✅ **HOW**: detectFieldMapping() function matches headers to standard fields (address, tenant, rentAmount, etc.)
- ✅ **WHEN**: Triggered automatically when connecting/switching tables
- ✅ **RESULT**: fieldMapping saved and used by AI agent - no more re-mapping!

**Current Persistence (COMPLETE):**
- Auto-detects field mappings when connecting table ✅
- Saves mappings to DB automatically ✅
- AI agent uses saved mappings (doesn't re-map) ✅
- Custom field types saved per-table ✅
- Restored on app refresh ✅

---

### November 23, 2025 - BEST PRACTICES APPLIED: Code Quality & Batch Operations

**REFINEMENTS: Applied best practices for maintainability and batch operations**

- ✅ **REFACTORED**: Extracted `buildFieldTypesMapping()` helper to eliminate 75% code duplication
- ✅ **FIXED**: Batch operations now properly handle field type awareness (add 2+ columns at once)
- ✅ **IMPROVED**: Settings mutation strategy ensures subsequent batch actions see previous results
- ✅ **ENHANCED**: Code maintainability - single source of truth for field types building
- ✅ **VERIFIED**: All 4 input channels (text/voice/Word/PDF) use same field type logic

**Code Quality Improvements:**
- Reduced field type building code from 112 lines → 29 lines (-75% duplication)
- Helper function: `buildFieldTypesMapping(settings)` called 4 times consistently
- Settings properly mutated with `let` instead of `const` for batch processing
- Each action re-fetches and updates `settings` reference for next action
- TypeScript type-safe with proper inference

**Batch Operation Examples:**
- ✅ "Добавь колонку количество (number) и заполни значениями 5, 10"
- ✅ "Создай три колонки: статус (text), цена (money), дата (date)"
- ✅ "Добавь колонка А и затем обнови всю таблицу"

**Agent Now Fully Optimized:**
- ✅ See all custom columns with their types
- ✅ Create custom columns with AUTO-DETECTED types
- ✅ Change column types POST-CREATION via new endpoint
- ✅ Process MULTIPLE commands in single request
- ✅ Batch operations see types from previous actions ← NEW ✅

---

### November 23, 2025 (Earlier) - AGENT CAPABILITIES AUDIT COMPLETE: Full Type Detection & Custom Field Management

**CRITICAL IMPROVEMENTS: Agent can now handle ALL column types correctly**

- ✅ **FIXED**: Automatic type detection for Excel columns (text, number, date, money)
- ✅ **ADDED**: `detectColumnType()` function for intelligent data analysis
- ✅ **ADDED**: Support for "money" type in canonical fields
- ✅ **ADDED**: `/api/custom-fields/update-type` endpoint to change field types
- ✅ **ADDED**: `updateFieldTypeMapping()` storage method for type persistence
- ✅ **ENHANCED**: Excel import now analyzes data and creates columns with correct types
- ✅ **ENHANCED**: AI context now includes field type information for smarter commands
- ✅ **FIXED**: Custom field types persist across sessions via `fieldTypesMapping`

**Architecture Improvements:**
- Type detection works on sample data (first 20 rows)
- Automatic distinction between money and number types (currency patterns)
- Date format detection (YYYY-MM-DD, DD.MM.YYYY, DD/MM/YYYY)
- AI analyzes detected types before creating columns
- Field types stored in database for consistency

---

### November 22, 2025 - CRITICAL FIX: Custom Columns Now Table-Specific, Not Browser-Specific

**FIXED: Complete architectural redesign - custom columns now pulled directly from Google Sheets**

- ✅ **REMOVED**: Browser ID persistence system (localStorage, sync endpoint, all related code)
- ✅ **CHANGED**: Custom columns now fetched from Google Sheet headers instead of database
- ✅ **CHANGED**: Custom columns are table-specific, not user/browser-specific
- ✅ **IMPLEMENTED**: `getCustomFieldsFromSheet()` function extracts custom fields from Google Sheet structure
- ✅ **IMPLEMENTED**: `/api/user-settings` now returns custom fields from Google Sheet
- ✅ **REMOVED**: Database storage of custom field definitions

**Architecture Before (BROKEN):**
- Custom fields stored in DB with userId binding
- Each browser got unique userId → custom fields disappeared after logout
- Browser-specific, not table-specific
- User couldn't work with multiple Google accounts

**Architecture Now (WORKING):**
1. When user connects Google Sheet, system reads all column headers
2. Standard fields: address, tenant, contract_date, rent_amount, payment_due_date, payment_status, last_payment, notes
3. Everything else → custom fields (pulled directly from Sheet)
4. Custom fields live in Google Sheet, not database
5. User can work with ANY Google account - custom columns follow the table, not the browser
6. Add custom column → adds to Google Sheet automatically
7. Switch to different Google account → sees that account's table structure

**Key Benefits:**
- ✅ Custom columns persist across all sessions and browsers
- ✅ Works with multiple Google accounts seamlessly
- ✅ Table-specific, not user/browser-specific
- ✅ Single source of truth: Google Sheet structure
- ✅ No session/cookie dependencies

**What Changed:**
- REMOVED: `client/src/lib/browser-id.ts` (entire file deleted)
- REMOVED: `/api/sync-browser-id` endpoint
- REMOVED: Browser ID localStorage logic
- REMOVED: Browser ID session management from `server/index.ts`
- ADDED: `getCustomFieldsFromSheet()` in `server/google-oauth.ts`
- UPDATED: `/api/user-settings` - now fetches custom fields from Google Sheet
- UPDATED: `/api/custom-fields` - no longer saves to database
- UPDATED: Session generation - simple, no browser ID tracking

### November 21, 2025 - PRODUCTION READY - OAuth Fixed via Replit Connectors

**CRITICAL FIX: Complete OAuth Architecture Redesign**

- ❌ **REMOVED**: All popup-based OAuth code (~200+ lines) including COOP headers, postMessage handlers, and manual token extraction
- ❌ **REMOVED**: Broken Cross-Origin-Opener-Policy approach that failed in production
- ✅ **IMPLEMENTED**: Replit's built-in Google Sheets Connectors integration
- ✅ **IMPLEMENTED**: Simplified `/api/google-sheets/connect` endpoint that verifies Replit authorization
- ✅ **IMPLEMENTED**: `/api/google-sheets/list` endpoint using Google Drive API with authenticated client
- ✅ **IMPLEMENTED**: `/api/google-sheets/create-template` endpoint for spreadsheet creation
- ✅ **ADDED**: Proper `google` library imports in routes.ts for Drive API access
- ✅ **VERIFIED**: All 5 Google Sheets endpoints working (connect, list, create-template, headers, disconnect)
- ✅ **VERIFIED**: All storage methods in place (updateOAuthTokens, updateUserSettings, etc.)

**How It Works Now:**
1. User authorizes Google Sheets once in Replit integrations panel
2. User clicks "Войти через Google" in app
3. System verifies authorization with Replit Connectors
4. App marks user as connected with marker token in database
5. Replit automatically manages all tokens from that point forward
6. No popups, no manual token handling - seamless integration

**Testing Results:**
- ✅ All endpoints responding with HTTP 200
- ✅ `/api/google-sheets/connect` returning success
- ✅ User settings endpoint working
- ✅ App settings endpoint working
- ✅ Homepage loading correctly
- ✅ No errors in server logs
- ✅ All critical imports and exports verified

**Architecture Changes:**
- Removed dependency on manual OAuth flows
- Switched to Replit's automatic OAuth management
- Simplified token storage (just marker tokens in DB)
- Real token management delegated to Replit Connectors
- Much more reliable for production use

## User Preferences

- I prefer simple language.
- I want iterative development.
- Ask before making major changes.
- I prefer detailed explanations.
- Do not make changes to the folder Z.
- Do not make changes to the file Y.

## System Architecture

The system is built on a modern full-stack architecture with a clear separation between frontend and backend.

### UI/UX Decisions

- **Design System**: Shadcn UI with Tailwind CSS for a consistent and modern look.
- **Theming**: Supports both dark and light themes.
- **Color Scheme**: Green primary color (#1a7f1f) throughout application
- **Branding**: "Умный помощник" (Smart Assistant)
- **User Flow**: Emphasizes intuitive interaction for managing properties, payments, and analytics.

### Technical Implementations

- **Frontend**: Developed with React and TypeScript, using Wouter for routing and TanStack Query for data management.
- **Backend**: Powered by Node.js and Express, handling API requests and Google Sheets Connectors integration.
- **Data Storage**: PostgreSQL with Drizzle ORM for storing user settings and OAuth tokens. Google Sheets serves as primary data store for rental properties.
- **File Management**: Export utilities using jsPDF (PDF), XLSX (Excel), and native CSV generation.
- **OAuth**: Replit's built-in Google Sheets Connectors (no manual popup handling)

## All UI Functions Available to Agent

### Pages & Navigation
- **Properties Page** (`/`) - Main table with all properties
  - View all properties in table format
  - Sort by any column (address, tenant, rent, status, date, notes)
  - Filter by payment status (paid/pending/overdue)
  - Search by address or tenant name
  - Column visibility toggle (all columns visible by default)

- **Analytics Page** (`/analytics`) - Statistics and insights
  - View total properties count
  - View total revenue with currency conversion
  - View average rent amount
  - View payment status distribution (pie chart)
  - View revenue trend (line chart)
  - View property list by status

- **Settings Page** (`/settings`) - Configuration
  - Select currency (USD/RUB/EUR/GBP/JPY/CNY)
  - Select date format
  - Toggle notifications
  - Toggle overdue alerts
  - Manage custom fields (add/remove)
  - Select Google Sheet
  - View OAuth connection status

### Property Management (Agent Can Do)
- **Add Property**
  - Click "Добавить объект" or press Ctrl+N
  - Fill form: address, tenant, contract date, rent amount, payment due date, payment status, last payment, notes
  - Add custom field values
  - Click Save

- **Edit Property**
  - Click edit icon on any property row
  - Modify any field (including custom fields with all types)
  - Update payment status, dates, amounts, money fields
  - Click Save

- **Delete Property**
  - Click delete icon on any property row
  - Confirm deletion in dialog
  - Property removed from table and Google Sheets

- **Bulk Operations**
  - Select multiple properties via checkboxes
  - Mark all selected as paid
  - Delete all selected properties

### Search & Filter (Agent Can Do)
- **Search Properties**
  - Type in search box (finds by address or tenant name)
  - Press Ctrl+F to focus search
  - Real-time filtering

- **Filter by Status**
  - Click status filter dropdown
  - Select: All / Paid / Pending / Overdue
  - Table updates immediately

- **Sort Properties**
  - Click column header to sort
  - Click again to reverse sort order
  - Works with all column types including money fields

### Column Management (Agent Can Do)
- **Toggle Column Visibility**
  - Click "Видимость колонок" button
  - Check/uncheck any column
  - All columns visible by default
  - New custom fields auto-visible

- **Add Custom Field**
  - Click "Добавить колонку"
  - Enter field name
  - Select type: Text / Number / Date / Money
  - Click Add
  - Field immediately appears in all properties
  - Money fields auto-convert to selected currency

- **Remove Custom Field**
  - Click settings button
  - Click remove icon next to custom field
  - Confirm removal
  - Field removed from all properties

### Data Export (Agent Can Do)
- **Export to Excel**
  - Click "Экспорт" → "Excel"
  - Download XLSX with:
    - Green header row with white text
    - Colored status cells (green for paid, red for overdue, yellow for pending)
    - Money formatting with thousands separators
    - Auto-width columns

- **Export to PDF**
  - Click "Экспорт" → "PDF"
  - Download PDF report with property table and statistics
  - Beautiful formatting with currency conversion applied

- **Export to CSV**
  - Click "Экспорт" → "CSV"
  - Download CSV file for spreadsheet applications
  - Values in selected currency

### Currency Conversion (Agent Can Do)
- **Change Currency**
  - Go to Settings
  - Select currency: USD / RUB / EUR / GBP / JPY / CNY
  - All values update across all pages immediately
  - Analytics shows converted amounts
  - Excel/PDF exports use selected currency
  - Custom money fields update in real-time

- **View Converted Values**
  - Rent amounts shown in selected currency
  - Custom money fields converted automatically
  - Analytics revenue in selected currency
  - All exports use selected currency

### Keyboard Shortcuts (Agent Can Use)
- **Ctrl+N** - Add new property
- **Ctrl+F** - Focus search box
- **Ctrl+M** - Mark all pending as paid

### Settings Management (Agent Can Do)
- **Date Format**
  - Settings → Select date format (dd.MM.yyyy)
  - All dates display in selected format

- **Notifications**
  - Settings → Toggle notifications enabled
  - Settings → Toggle overdue alerts
  - (Settings stored in database)

- **Custom Fields Setup**
  - Add multiple custom fields
  - Each field can be: Text / Number / Date / Money type
  - Money fields auto-convert to selected currency
  - All field types fully supported in property dialog

- **Google Sheet Selection**
  - Settings → Choose from available sheets
  - Automatic sync to selected sheet

### Property Details (Agent Can Do)
- **View Full Property Details**
  - Click info icon on property row
  - See all fields including custom fields with all types
  - View formatted dates and amounts in selected currency
  - All values properly converted

## Feature Specifications

- **Google Sheets Data Structure**: The system syncs with "Properties" Google Sheet with columns for address, tenant, contract date, rent amount, payment due date, payment status, last payment, notes.
- **Custom Fields**: Full support for text, number, date, and money types. Money fields automatically convert to selected currency everywhere.
- **Real-time Conversion**: All currency conversions happen in real-time using live rates.
- **OAuth Management**: Replit Connectors handles Google OAuth 2.0 automatically - secure handling with automatic token management.

## External Dependencies

- **Google Sheets API**: Used for reading and writing rental property data via Replit Connectors.
- **PostgreSQL**: Stores user settings and application data.
- **jsPDF & html2canvas**: PDF export functionality
- **XLSX library**: Excel export with formatting
- **Lucide React**: UI icons throughout application

## Agent Capabilities Summary

**The Agent can perform ALL UI operations:**
- ✅ Navigate all pages (Properties, Analytics, Settings)
- ✅ Add/edit/delete properties with any field types (text/number/date/money)
- ✅ Search, filter, sort, and bulk manage properties
- ✅ Add/remove custom fields of any type with full support
- ✅ Toggle column visibility
- ✅ Export data (Excel with formatting/PDF/CSV)
- ✅ Change currency settings and verify real-time updates
- ✅ Configure notifications and alerts
- ✅ View detailed property information
- ✅ Use keyboard shortcuts
- ✅ Interact with all dialogs and forms

**Agent Testing Capabilities:**
- Autonomous browser testing with clicks and form submission
- Can test all features by simulating user interactions
- Can identify and fix bugs automatically
- Can validate functionality across all pages
- Can verify currency conversion across the entire application
- Can test all custom field types and export formats

## Deployment Status

✅ **PRODUCTION READY**
- All critical OAuth issues resolved
- Google Sheets integration working via Replit Connectors
- All endpoints tested and verified
- No breaking errors in logs
- Ready for user testing and deployment
