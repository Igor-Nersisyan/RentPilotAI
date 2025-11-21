# AI-Управляющий арендой помещений

## Overview

The AI-powered Property Rental Management system automates property rental management using AI for document processing, payment tracking, and analytics. Its main purpose is to streamline operations for landlords and property managers by providing a comprehensive dashboard, AI-driven data processing, and seamless integration with essential third-party services. The project aims to reduce manual effort, improve accuracy in record-keeping, and provide actionable insights into property performance.

### Key Capabilities

- **Dashboard**: Provides an overview of property statistics, upcoming events, and debtor alerts.
- **AI-driven Data Processing**: Handles natural language input (text and voice), document recognition (receipts, contracts), and automatically updates Google Sheets.
- **Google Sheets OAuth Integration**: Securely connects to user-specific Google Sheets, allowing selection from available spreadsheets and automatic token management.

## Recent Changes

### November 21, 2025 - Complete UI Feature Set with Full Agent Capabilities

**All UI features are now fully functional and Agent-operable:**

- **Fixed "money" type field handling** - Supports number inputs with automatic currency conversion
- **All columns visible by default** - Dynamic column visibility system ensures new fields are visible
- **Full export functionality** - Excel/PDF/CSV with beautiful formatting (green headers, colored statuses, money formatting)
- **Currency conversion everywhere** - All pages show values in selected currency (USD/RUB/EUR/etc.)
- **Complete property management** - Add/edit/delete/search/filter/sort properties
- **Custom fields** - Support for text/number/date/money types with validation
- **Analytics dashboard** - Real-time statistics with correct currency values
- **Google Sheets sync** - Automatic bidirectional synchronization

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
- **Color Scheme**: Green primary color (#1a7f1f) throughout
- **Branding**: "Умный помощник" (Smart Assistant)
- **User Flow**: Emphasizes intuitive interaction for adding properties, processing payments, and managing documents via text, voice, and file uploads.

### Technical Implementations

- **Frontend**: Developed with React and TypeScript, using Wouter for routing and TanStack Query for data management.
- **Backend**: Powered by Node.js and Express, handling API requests, Google Sheets integration, and AI service orchestration.
- **Data Storage**: PostgreSQL with Drizzle ORM for storing user settings and OAuth tokens. Google Sheets serves as the primary data store for rental property information.
- **AI Integration**: Direct API calls to OpenAI GPT-5 for text and image processing, and AssemblyAI for high-accuracy voice transcription, particularly for the Russian language.
- **File Management**: Multer is used for handling file uploads (e.g., receipts, contracts).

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
  - Select currency (USD/RUB/EUR/GBP/JPY)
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
  - Modify any field (including custom fields)
  - Update payment status, dates, amounts
  - Click Save

- **Delete Property**
  - Click delete icon on any property row
  - Confirm deletion in dialog
  - Property removed from table and Google Sheets

- **Bulk Operations**
  - Select multiple properties via checkboxes
  - Mark all selected as paid
  - Delete all selected properties
  - Edit multiple records at once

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
  - Supported: address, tenant, rent amount, status, contract date, notes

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
  - Field appears in all properties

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
    - Colored status cells (green/red/yellow)
    - Money formatting with thousands separators
    - Auto-width columns

- **Export to PDF**
  - Click "Экспорт" → "PDF"
  - Download PDF report with:
    - Property table
    - Statistics summary
    - Beautiful formatting

- **Export to CSV**
  - Click "Экспорт" → "CSV"
  - Download CSV file for spreadsheet apps

### Currency Conversion (Agent Can Do)
- **Change Currency**
  - Go to Settings
  - Select currency: USD / RUB / EUR / GBP / JPY / CNY
  - All values update across all pages
  - Analytics shows converted amounts
  - Excel/PDF exports use selected currency

- **View Converted Values**
  - Rent amounts shown in selected currency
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
  - Edit field values in property dialog

- **Google Sheet Selection**
  - Settings → Choose from available sheets
  - Automatic sync to selected sheet

### Property Details (Agent Can Do)
- **View Full Property Details**
  - Click info icon on property row
  - See all fields including custom fields
  - View formatted dates and amounts
  - Check conversion values in current currency

- **Delete from Details**
  - Click delete button in details modal
  - Confirm deletion

## Feature Specifications

- **Google Sheets Data Structure**: The system expects a "Properties" Google Sheet with specific columns: `ID`, `Address`, `Tenant`, `Contract Date`, `Rent Amount`, `Payment Due Date`, `Payment Status`, `Last Payment`, `Notes`.
- **Custom Fields**: Support for text, number, date, and money types. Money fields automatically convert to selected currency.
- **Smart Column Mapping**: Automatically maps common field names (Russian/English) to canonical fields, reducing duplication.
- **AI Processing Flows**:
  - **Text Input**: Natural language commands processed by GPT-5 to update Google Sheets.
  - **Voice Input**: Audio transcribed by AssemblyAI, then processed by GPT-5 to execute commands.
  - **Document Upload**: Images of receipts or contracts analyzed by GPT-5 Vision OCR to extract data and update records.
- **OAuth Management**: Secure handling of Google OAuth 2.0 for user authentication and authorization to access their Google Sheets, including automatic token refresh and secure storage in PostgreSQL.

## External Dependencies

- **Google Sheets API**: Used for reading and writing rental property data, integrated via OAuth 2.0.
- **OpenAI API**: Utilizes GPT-5 for natural language processing, document understanding (OCR), and intelligent data extraction.
- **AssemblyAI API**: Provides high-accuracy voice-to-text transcription services, especially for Russian language input.
- **PostgreSQL**: A relational database used for storing application-specific data, such as user settings, OAuth tokens, and field mappings.

## Agent Capabilities Summary

**The Agent can perform ALL UI operations:**
- ✅ Navigate all pages (Properties, Analytics, Settings)
- ✅ Add/edit/delete properties with any field types
- ✅ Search, filter, sort, and bulk manage properties
- ✅ Add/remove custom fields of any type
- ✅ Toggle column visibility
- ✅ Export data (Excel/PDF/CSV)
- ✅ Change currency settings
- ✅ Configure notifications and alerts
- ✅ View detailed property information
- ✅ Use keyboard shortcuts
- ✅ Interact with all dialogs and forms

**Agent Testing Capabilities:**
- Autonomous browser testing with clicks and form submission
- Can test all features by simulating user interactions
- Can identify and fix bugs automatically
- Can validate functionality across all pages
