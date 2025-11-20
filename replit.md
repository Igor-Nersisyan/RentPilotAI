# AI-Управляющий арендой помещений

## Overview

The AI-powered Property Rental Management system automates property rental management using AI for document processing, payment tracking, and analytics. Its main purpose is to streamline operations for landlords and property managers by providing a comprehensive dashboard, AI-driven data processing, and seamless integration with essential third-party services. The project aims to reduce manual effort, improve accuracy in record-keeping, and provide actionable insights into property performance.

### Key Capabilities

- **Dashboard**: Provides an overview of property statistics, upcoming events, and debtor alerts.
- **AI-driven Data Processing**: Handles natural language input (text and voice), document recognition (receipts, contracts), and automatically updates Google Sheets.
- **Google Sheets OAuth Integration**: Securely connects to user-specific Google Sheets, allowing selection from available spreadsheets and automatic token management.

## Recent Changes

### November 20, 2025 - Intelligent Field Mapping System

Implemented a unified column resolver system for flexible document imports:

- **Canonical Field Registry**: Created `shared/columnResolver.ts` with standard fields (address, tenant, rentAmount, notes, etc.) and multilingual synonyms (Russian/English)
- **Smart Column Mapping**: `smartMapExcelColumns` intelligently matches imported columns to standard fields before creating custom fields, reducing field duplication
- **Unified Resolution**: `buildCanonicalToIndex` handles both sheet labels and canonical names consistently across all read/write operations
- **Preserved Mappings**: Excel imports now preserve existing field mappings for columns not in the current import, preventing data loss during incremental imports
- **AI Integration**: Updated `processExcelImportWithAI` to use smart mapping as first pass, with AI providing default values for missing required fields

This system ensures "Заметки" maps to `notes` instead of `custom_Заметки`, and avoids incorrect mappings like "Тариф ЖКУ" to `rentAmount`.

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
- **User Flow**: Emphasizes intuitive interaction for adding properties, processing payments, and managing documents via text, voice, and file uploads.

### Technical Implementations

-   **Frontend**: Developed with React and TypeScript, using Wouter for routing and TanStack Query for data management.
-   **Backend**: Powered by Node.js and Express, handling API requests, Google Sheets integration, and AI service orchestration.
-   **Data Storage**: PostgreSQL with Drizzle ORM for storing user settings and OAuth tokens. Google Sheets serves as the primary data store for rental property information.
-   **AI Integration**: Direct API calls to OpenAI GPT-5 for text and image processing, and AssemblyAI for high-accuracy voice transcription, particularly for the Russian language.
-   **File Management**: Multer is used for handling file uploads (e.g., receipts, contracts).

### Feature Specifications

-   **Google Sheets Data Structure**: The system expects a "Properties" Google Sheet with specific columns: `ID`, `Address`, `Tenant`, `Contract Date`, `Rent Amount`, `Payment Due Date`, `Payment Status`, `Last Payment`, `Notes`.
-   **AI Processing Flows**:
    -   **Text Input**: Natural language commands processed by GPT-5 to update Google Sheets.
    -   **Voice Input**: Audio transcribed by AssemblyAI, then processed by GPT-5 to execute commands.
    -   **Document Upload**: Images of receipts or contracts analyzed by GPT-5 Vision OCR to extract data and update records.
-   **OAuth Management**: Secure handling of Google OAuth 2.0 for user authentication and authorization to access their Google Sheets, including automatic token refresh and secure storage in PostgreSQL.

## External Dependencies

-   **Google Sheets API**: Used for reading and writing rental property data, integrated via OAuth 2.0.
-   **OpenAI API**: Utilizes GPT-5 for natural language processing, document understanding (OCR), and intelligent data extraction.
-   **AssemblyAI API**: Provides high-accuracy voice-to-text transcription services, especially for Russian language input.
-   **PostgreSQL**: A relational database used for storing application-specific data, such as user settings, OAuth tokens, and field mappings.