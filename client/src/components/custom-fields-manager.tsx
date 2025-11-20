import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Plus, Trash2, List } from "lucide-react";

const DEMO_USER_ID = "demo-user";

interface CustomField {
  name: string;
  type: "text" | "number" | "date";
}

interface UserSettings {
  userId: string;
  customFields?: CustomField[];
  spreadsheetId?: string | null;
  fieldMapping?: Record<string, string> | null;
}

export function CustomFieldsManager() {
  return null;
}