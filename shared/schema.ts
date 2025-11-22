import { z } from "zod";
import { pgTable, text, jsonb, timestamp, primaryKey } from "drizzle-orm/pg-core";

// Custom field definition
export const customFieldSchema = z.object({
  name: z.string(), // e.g., "Количество жильцов"
  type: z.enum(["text", "number", "date", "money"]),
});

export type CustomField = z.infer<typeof customFieldSchema>;

// Property data models
export const propertySchema = z.object({
  id: z.string(),
  address: z.string(),
  tenant: z.string(),
  contractDate: z.string(),
  rentAmount: z.number(),
  paymentDueDate: z.string(),
  paymentStatus: z.enum(["paid", "pending", "overdue"]),
  daysOverdue: z.number().optional(),
  lastPaymentDate: z.string().optional(),
  notes: z.string().optional(),
  customFields: z.record(z.string(), z.any()).optional(), // Dynamic custom fields
});

export type Property = z.infer<typeof propertySchema>;

export const dashboardStatsSchema = z.object({
  totalProperties: z.number(),
  totalRevenue: z.number(),
  occupancyRate: z.number(),
  pendingPayments: z.number(),
  paidCount: z.number().optional(),
  pendingCount: z.number().optional(),
  overdueCount: z.number().optional(),
});

export type DashboardStats = z.infer<typeof dashboardStatsSchema>;

export const upcomingEventSchema = z.object({
  id: z.string(),
  propertyAddress: z.string(),
  eventType: z.enum(["payment_due", "contract_renewal", "inspection"]),
  date: z.string(),
  description: z.string(),
});

export type UpcomingEvent = z.infer<typeof upcomingEventSchema>;

export const debtorSchema = z.object({
  id: z.string(),
  tenant: z.string(),
  propertyAddress: z.string(),
  amountOwed: z.number(),
  daysOverdue: z.number(),
});

export type Debtor = z.infer<typeof debtorSchema>;

// Tags schema
export const tagSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string().min(1, "Название тега обязательно"),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, "Цвет должен быть в формате #RRGGBB"),
});

export type Tag = z.infer<typeof tagSchema>;

export const createTagSchema = z.object({
  name: z.string().min(1, "Название тега обязательно"),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, "Цвет должен быть в формате #RRGGBB"),
});

export type CreateTagInput = z.infer<typeof createTagSchema>;

export const updateTagSchema = z.object({
  name: z.string().min(1, "Название тега обязательно").optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, "Цвет должен быть в формате #RRGGBB").optional(),
});

export type UpdateTagInput = z.infer<typeof updateTagSchema>;

export const propertyTagSchema = z.object({
  propertyId: z.string(),
  tagId: z.string(),
});

export type PropertyTag = z.infer<typeof propertyTagSchema>;

export const textInputSchema = z.object({
  message: z.string().min(1, "Сообщение не может быть пустым"),
});

export type TextInputData = z.infer<typeof textInputSchema>;

export const voiceInputSchema = z.object({
  audioData: z.string(),
});

export type VoiceInputData = z.infer<typeof voiceInputSchema>;

export const aiProcessingResultSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  updatedProperties: z.array(propertySchema).optional(),
  error: z.string().optional(),
});

export type AIProcessingResult = z.infer<typeof aiProcessingResultSchema>;

export const documentProcessingResultSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  extractedData: z.object({
    payer: z.string().optional(),
    amount: z.number().optional(),
    date: z.string().optional(),
    propertyAddress: z.string().optional(),
    tenant: z.string().optional(),
    contractDate: z.string().optional(),
    rentAmount: z.number().optional(),
  }).optional(),
  error: z.string().optional(),
});

export type DocumentProcessingResult = z.infer<typeof documentProcessingResultSchema>;

// User settings and configuration
export const fieldMappingSchema = z.record(z.string(), z.string());

export type FieldMapping = z.infer<typeof fieldMappingSchema>;

export const appSettingsSchema = z.object({
  userId: z.string(),
  currency: z.enum(["RUB", "USD", "EUR", "KZT"]).default("RUB"),
  dateFormat: z.string().default("dd.MM.yyyy"),
  notificationsEnabled: z.boolean().default(true),
  overdueAlerts: z.boolean().default(true),
  visibleColumns: z.array(z.string()).optional(), // Column names to show in table
});

export type AppSettings = z.infer<typeof appSettingsSchema>;

export const userSettingsSchema = z.object({
  userId: z.string(),
  spreadsheetId: z.string().optional(),
  spreadsheetName: z.string().optional(),
  fieldMapping: fieldMappingSchema.optional(),
  customFields: z.array(customFieldSchema).optional(), // User-defined custom fields
  fieldTypesMapping: z.record(z.string(), z.string()).optional(), // Mapping of field names to types for display
  oauthTokens: z.object({
    access_token: z.string(),
    refresh_token: z.string().optional(),
    expiry_date: z.number().optional(),
  }).optional(),
});

export type UserSettings = z.infer<typeof userSettingsSchema>;

export const spreadsheetInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
});

export type SpreadsheetInfo = z.infer<typeof spreadsheetInfoSchema>;

// API request validation schemas
export const updateSpreadsheetRequestSchema = z.object({
  spreadsheetId: z.string().min(1, "Spreadsheet ID обязателен"),
  spreadsheetName: z.string().optional(),
});

export type UpdateSpreadsheetRequest = z.infer<typeof updateSpreadsheetRequestSchema>;

export const updateFieldMappingRequestSchema = z.object({
  fieldMapping: fieldMappingSchema,
});

export type UpdateFieldMappingRequest = z.infer<typeof updateFieldMappingRequestSchema>;

export const updateOAuthTokensRequestSchema = z.object({
  access_token: z.string().min(1, "Access token обязателен"),
  refresh_token: z.string().optional(),
  expiry_date: z.number().optional(),
});

export type UpdateOAuthTokensRequest = z.infer<typeof updateOAuthTokensRequestSchema>;

// Database tables using Drizzle ORM
export const userSettings = pgTable("user_settings", {
  userId: text("user_id").primaryKey(),
  spreadsheetId: text("spreadsheet_id"),
  spreadsheetName: text("spreadsheet_name"),
  fieldMapping: jsonb("field_mapping").$type<FieldMapping>(),
  customFields: jsonb("custom_fields").$type<CustomField[]>(),
  fieldTypesMapping: jsonb("field_types_mapping").$type<Record<string, string>>(),
  oauthTokens: jsonb("oauth_tokens").$type<{
    access_token: string;
    refresh_token?: string;
    expiry_date?: number;
  }>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type UserSettingsDB = typeof userSettings.$inferSelect;
export type UserSettingsInsert = typeof userSettings.$inferInsert;

// App settings table for currency, date format, etc
export const appSettings = pgTable("app_settings", {
  userId: text("user_id").primaryKey(),
  currency: text("currency").default("RUB"),
  dateFormat: text("date_format").default("dd.MM.yyyy"),
  notificationsEnabled: text("notifications_enabled").default("true"),
  overdueAlerts: text("overdue_alerts").default("true"),
  visibleColumns: text("visible_columns"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type AppSettingsDB = typeof appSettings.$inferSelect;
export type AppSettingsInsert = typeof appSettings.$inferInsert;

// Tags table
export const tags = pgTable("tags", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type TagDB = typeof tags.$inferSelect;
export type TagInsert = typeof tags.$inferInsert;

// Property-Tag junction table
export const propertyTags = pgTable(
  "property_tags",
  {
    propertyId: text("property_id").notNull(),
    tagId: text("tag_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({
      columns: [table.propertyId, table.tagId],
    }),
  })
);

export type PropertyTagDB = typeof propertyTags.$inferSelect;
export type PropertyTagInsert = typeof propertyTags.$inferInsert;
