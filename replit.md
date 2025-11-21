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

### November 21, 2025 - Complete UI Feature Set - READY FOR PRODUCTION

**All UI features are fully functional and Agent-operable:**

- **Fixed "money" type field handling** - Supports number inputs with automatic currency conversion in all dialogs
- **All columns visible by default** - Dynamic column visibility system ensures all fields (standard + custom) are visible on load
- **Full export functionality** - Excel with green headers, colored statuses, auto-width columns; PDF reports; CSV data
- **Currency conversion everywhere** - All pages show values in selected currency with real-time updates
- **Complete property management** - Add/edit/delete/search/filter/sort properties with all field types
- **Custom fields** - Support for text/number/date/money types with full validation and conversion
- **Analytics dashboard** - Real-time statistics with correct currency values and trend charts
- **Google Sheets sync** - Automatic bidirectional synchronization with user's selected sheet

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
- **Backend**: Powered by Node.js and Express, handling API requests and Google Sheets OAuth integration.
- **Data Storage**: PostgreSQL with Drizzle ORM for storing user settings and OAuth tokens. Google Sheets serves as primary data store for rental properties.
- **File Management**: Export utilities using jsPDF (PDF), XLSX (Excel), and native CSV generation.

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
- **OAuth Management**: Secure handling of Google OAuth 2.0 for user authentication and authorization to access their Google Sheets.

## External Dependencies

- **Google Sheets API**: Used for reading and writing rental property data, integrated via OAuth 2.0.
- **PostgreSQL**: Stores user settings, OAuth tokens, and application data.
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
