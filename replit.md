# AI-Управляющий арендой помещений

## Overview

The AI-powered Property Rental Management system is a comprehensive solution designed to streamline operations for landlords and property managers. Its primary purpose is to provide a comprehensive dashboard with real-time analytics, currency conversion, robust data export capabilities (Excel, PDF, CSV), and seamless bidirectional integration with Google Sheets. The project aims to reduce manual effort, improve record-keeping accuracy, and deliver actionable insights into property performance, ultimately enhancing efficiency and profitability in property management.

## Recent Changes

**Date: 2025-11-25 (Final Fix - COMPLETE SOLUTION)**
- **Issue Identified**: When loading rental contracts from images/scans, the AI agent only extracted basic fields (address, tenant, contractDate, rentAmount, paymentDueDate) and ignored custom fields. For example, if the contract contained area information, it would be recorded in notes instead of the "Площадь (м²)" custom field.

- **Root Cause**: The `processDocumentWithAI()` function was hardcoded to extract only 5 standard fields and had no context about custom fields in the spreadsheet.

- **Solution Implemented**:
  1. **Modified `processDocumentWithAI()` in `openai-client.ts`**:
     - Now accepts optional `fieldMapping` parameter
     - Dynamically builds a list of all custom fields from fieldMapping
     - Updated AI prompt to include custom field examples and instructions
     - AI now returns extracted custom field data in `customFields` object
  
  2. **Modified document processing in `routes.ts` (line 1930)**:
     - Passes `validatedMapping` to `processDocumentWithAI()` so it knows about custom fields
     - When contract data is received (lines 1982-2011):
       - Extracts customFields from AI result
       - Cleans out null/undefined/empty values
       - Includes customFields in `writePropertyWithMapping()` call
  
  3. **Previously fixed `update_field` handler** (lines 1275-1289):
     - Correctly differentiates between standard and custom fields
     - Wraps custom fields in `customFields` object before sending to update function

- **Files Modified**: `server/openai-client.ts`, `server/routes.ts`
- **Impact**: AI can now extract ANY custom field data from rental contracts, including area, utilities tariff, number of residents, phone, inspection dates, etc.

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