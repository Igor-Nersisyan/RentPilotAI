import { z } from "zod";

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
});

export type Property = z.infer<typeof propertySchema>;

export const dashboardStatsSchema = z.object({
  totalProperties: z.number(),
  totalRevenue: z.number(),
  occupancyRate: z.number(),
  pendingPayments: z.number(),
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
