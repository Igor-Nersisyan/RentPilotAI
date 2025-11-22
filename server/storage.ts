import { eq, and } from "drizzle-orm";
import { db } from "./db";
import { userSettings, appSettings, tags, propertyTags, type UserSettingsDB, type UserSettingsInsert, type AppSettingsDB, type AppSettingsInsert, type FieldMapping, type CustomField, type TagDB, type TagInsert, type PropertyTagInsert } from "@shared/schema";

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
  async updateCustomFields(userId: string, customFields: CustomField[]) {
    const settings = await this.getUserSettings(userId);
    if (!settings) {
      throw new Error("User settings not found");
    }

    await db
      .update(userSettings)
      .set({
        customFields,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, userId));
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

// Tag storage class
class TagStorage {
  async createTag(userId: string, name: string, color: string): Promise<TagDB> {
    const id = Math.random().toString(36).substring(2, 11);
    const result = await db
      .insert(tags)
      .values({ id, userId, name, color })
      .returning();
    return result[0];
  }

  async getUserTags(userId: string): Promise<TagDB[]> {
    return db
      .select()
      .from(tags)
      .where(eq(tags.userId, userId));
  }

  async getTag(tagId: string): Promise<TagDB | undefined> {
    const result = await db
      .select()
      .from(tags)
      .where(eq(tags.id, tagId))
      .limit(1);
    return result[0];
  }

  async updateTag(tagId: string, updates: Partial<Omit<TagInsert, "id" | "userId">>): Promise<TagDB | null> {
    const result = await db
      .update(tags)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(tags.id, tagId))
      .returning();
    return result[0] || null;
  }

  async deleteTag(tagId: string): Promise<boolean> {
    await db.delete(propertyTags).where(eq(propertyTags.tagId, tagId));
    const result = await db.delete(tags).where(eq(tags.id, tagId)).returning();
    return result.length > 0;
  }

  async addTagToProperty(propertyId: string, tagId: string): Promise<void> {
    await db
      .insert(propertyTags)
      .values({ propertyId, tagId })
      .onConflictDoNothing();
  }

  async removeTagFromProperty(propertyId: string, tagId: string): Promise<void> {
    await db
      .delete(propertyTags)
      .where(
        and(
          eq(propertyTags.propertyId, propertyId),
          eq(propertyTags.tagId, tagId)
        )
      );
  }

  async getPropertyTags(propertyId: string): Promise<TagDB[]> {
    const result = await db
      .select({ tags: tags })
      .from(propertyTags)
      .innerJoin(tags, eq(propertyTags.tagId, tags.id))
      .where(eq(propertyTags.propertyId, propertyId));
    return result.map(r => r.tags);
  }

  async getPropertiesWithTag(tagId: string): Promise<string[]> {
    const result = await db
      .select({ propertyId: propertyTags.propertyId })
      .from(propertyTags)
      .where(eq(propertyTags.tagId, tagId));
    return result.map(r => r.propertyId);
  }
}

export const userSettingsStorage = new UserSettingsStorage();
export const appSettingsStorage = new AppSettingsStorage();
export const tagStorage = new TagStorage();