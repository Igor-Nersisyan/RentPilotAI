import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Plus, Trash2, Loader2 } from "lucide-react";

const DEMO_USER_ID = "demo-user";

export default function Settings() {

  const { data: userSettings, isLoading } = useQuery({
    queryKey: ["/api/user-settings", DEMO_USER_ID],
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Настройки</h1>
        <p className="text-muted-foreground mt-2">
          Подключите Google Sheets и настройте дополнительные поля
        </p>
      </div>

      <GoogleSheetsConnect />

    </div>
  );
}