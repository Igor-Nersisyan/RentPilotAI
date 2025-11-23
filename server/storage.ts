import { eq } from "drizzle-orm";
import { db } from "./db";
import { userSettings, appSettings, type UserSettingsDB, type UserSettingsInsert, type AppSettingsDB, type AppSettingsInsert, type FieldMapping, type CustomField } from "@shared/schema";

/**
 * Storage service for user settings using PostgreSQL via Drizzle ORM
 */
class UserSettingsStorage {
  /**
   * Get user settings by userId
   */
  async getUserSettings(userId: string): Promise<UserSettingsDB | undefined> {
    const result = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    return result[0];
  }

  /**
   * Create new user settings
   */
  async createUserSettings(userId: string): Promise<UserSettingsDB> {
    const result = await db
      .insert(userSettings)
      .values({
        userId,
      })
      .returning();

    return result[0];
  }

  /**
   * Get or create user settings
   */
  async getOrCreateUserSettings(userId: string): Promise<UserSettingsDB> {
    let settings = await this.getUserSettings(userId);
    if (!settings) {
      settings = await this.createUserSettings(userId);
    }
    return settings;
  }

  /**
   * Update specific fields in user settings
   */
  async updateUserSettings(
    userId: string,
    updates: Partial<Omit<UserSettingsInsert, "userId">>
  ): Promise<UserSettingsDB | null> {
    const result = await db
      .update(userSettings)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, userId))
      .returning();

    return result[0] || null;
  }

  /**
   * Update spreadsheet information (creates user settings if not exists)
   */
  async updateSpreadsheet(
    userId: string,
    spreadsheetId: string,
    spreadsheetName?: string
  ): Promise<UserSettingsDB> {
    await this.getOrCreateUserSettings(userId);
    const result = await this.updateUserSettings(userId, {
      spreadsheetId,
      spreadsheetName,
    });
    if (!result) {
      throw new Error("Failed to update spreadsheet");
    }
    return result;
  }

  /**
   * Update field mapping (creates user settings if not exists)
   */
  async updateFieldMapping(userId: string, fieldMapping: FieldMapping): Promise<UserSettingsDB> {
    await this.getOrCreateUserSettings(userId);
    const result = await this.updateUserSettings(userId, {
      fieldMapping,
    });
    if (!result) {
      throw new Error("Failed to update field mapping");
    }
    return result;
  }

  /**
   * Update custom fields (creates user settings if not exists)
   */
  async updateCustomFields(userId: string, customFields: CustomField[]): Promise<UserSettingsDB> {
    const settings = await this.getUserSettings(userId);
    if (!settings) {
      throw new Error("User settings not found");
    }

    const result = await db
      .update(userSettings)
      .set({
        customFields,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, userId))
      .returning();

    if (!result || !result[0]) {
      throw new Error("Failed to update custom fields");
    }

    return result[0];
  }

  /**
   * Update field type mapping (stores type information for custom fields)
   */
  async updateFieldTypeMapping(userId: string, fieldTypesMapping: Record<string, string>): Promise<UserSettingsDB> {
    await this.getOrCreateUserSettings(userId);
    const result = await this.updateUserSettings(userId, {
      fieldTypesMapping,
    });
    if (!result) {
      throw new Error("Failed to update field type mapping");
    }
    return result;
  }

  /**
   * Update OAuth tokens (creates user settings if not exists)
   */
  async updateOAuthTokens(
    userId: string,
    tokens: {
      access_token: string;
      refresh_token?: string;
      expiry_date?: number;
    }
  ): Promise<UserSettingsDB> {
    await this.getOrCreateUserSettings(userId);
    const result = await this.updateUserSettings(userId, {
      oauthTokens: tokens,
    });
    if (!result) {
      throw new Error("Failed to update OAuth tokens");
    }
    return result;
  }

  /**
   * Delete user settings
   */
  async deleteUserSettings(userId: string): Promise<boolean> {
    const result = await db
      .delete(userSettings)
      .where(eq(userSettings.userId, userId))
      .returning();

    return result.length > 0;
  }

  /**
   * Check if user has configured settings
   */
  async hasUserSettings(userId: string): Promise<boolean> {
    const settings = await this.getUserSettings(userId);
    return !!settings;
  }

  /**
   * Get all user IDs (for debugging/admin)
   */
  async getAllUserIds(): Promise<string[]> {
    const result = await db.select({ userId: userSettings.userId }).from(userSettings);
    return result.map((row) => row.userId);
  }
}

// Singleton instance
class AppSettingsStorage {
  async getAppSettings(userId: string): Promise<AppSettingsDB | undefined> {
    const result = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.userId, userId))
      .limit(1);
    return result[0];
  }

  async getOrCreateAppSettings(userId: string): Promise<AppSettingsDB> {
    let settings = await this.getAppSettings(userId);
    if (!settings) {
      const result = await db
        .insert(appSettings)
        .values({ userId })
        .returning();
      settings = result[0];
    }
    return settings;
  }

  async updateAppSettings(
    userId: string,
    updates: Partial<Omit<AppSettingsInsert, "userId">>
  ): Promise<AppSettingsDB | null> {
    const result = await db
      .update(appSettings)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.userId, userId))
      .returning();
    return result[0] || null;
  }
}

export const userSettingsStorage = new UserSettingsStorage();
export const appSettingsStorage = new AppSettingsStorage();