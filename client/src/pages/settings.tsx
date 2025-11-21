import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Plus, Trash2, Loader2 } from "lucide-react";

export default function Settings() {

  const { data: userSettings, isLoading } = useQuery({
    queryKey: ["/api/user-settings"],
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Настройки</h1>
        <p className="text-muted-foreground mt-2">
          Подключите Google Sheets для управления вашей недвижимостью
        </p>
      </div>

      <GoogleSheetsConnect />

    </div>
  );
}