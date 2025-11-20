
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Plus, Trash2, Loader2 } from "lucide-react";

const DEMO_USER_ID = "demo-user";

interface CustomField {
  name: string;
  type: "text" | "number" | "date";
}

export default function Settings() {
  const { toast } = useToast();
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<"text" | "number" | "date">("text");

  const { data: userSettings, isLoading } = useQuery({
    queryKey: ["/api/user-settings", DEMO_USER_ID],
  });

  const customFields = (userSettings as any)?.customFields || [];

  const addFieldMutation = useMutation({
    mutationFn: async (field: CustomField) => {
      const updatedFields = [...customFields, field];
      return apiRequest(
        "POST",
        `/api/custom-fields/${DEMO_USER_ID}`,
        { customFields: updatedFields }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings", DEMO_USER_ID] });
      setNewFieldName("");
      setNewFieldType("text");
      toast({
        title: "Колонка добавлена",
        description: "Новая колонка добавлена в таблицу",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось добавить колонку",
        variant: "destructive",
      });
    },
  });

  const removeFieldMutation = useMutation({
    mutationFn: async (fieldName: string) => {
      const updatedFields = customFields.filter((f: CustomField) => f.name !== fieldName);
      return apiRequest(
        "POST",
        `/api/custom-fields/${DEMO_USER_ID}`,
        { customFields: updatedFields }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings", DEMO_USER_ID] });
      toast({
        title: "Колонка удалена",
        description: "Колонка удалена из таблицы",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось удалить колонку",
        variant: "destructive",
      });
    },
  });

  const handleAddField = () => {
    if (!newFieldName.trim()) {
      toast({
        title: "Ошибка",
        description: "Введите название поля",
        variant: "destructive",
      });
      return;
    }

    if (customFields.some((f: CustomField) => f.name === newFieldName)) {
      toast({
        title: "Ошибка",
        description: "Поле с таким названием уже существует",
        variant: "destructive",
      });
      return;
    }

    addFieldMutation.mutate({
      name: newFieldName,
      type: newFieldType,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Настройки</h1>
        <p className="text-muted-foreground mt-2">
          Подключите Google Sheets и настройте дополнительные поля
        </p>
      </div>

      <GoogleSheetsConnect />

      <Card>
        <CardHeader>
          <CardTitle>Дополнительные колонки</CardTitle>
          <CardDescription>
            Добавьте пользовательские колонки в таблицу. Колонки будут автоматически созданы в Google Sheets.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-end">
            <div className="space-y-2">
              <Label htmlFor="field-name">Название колонки</Label>
              <Input
                id="field-name"
                placeholder="Например: Количество жильцов"
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleAddField();
                  }
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="field-type">Тип</Label>
              <Select value={newFieldType} onValueChange={(value: any) => setNewFieldType(value)}>
                <SelectTrigger id="field-type" className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Текст</SelectItem>
                  <SelectItem value="number">Число</SelectItem>
                  <SelectItem value="date">Дата</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button 
              onClick={handleAddField}
              disabled={addFieldMutation.isPending}
            >
              {addFieldMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 mr-2" />
              )}
              Добавить
            </Button>
          </div>

          {customFields.length > 0 && (
            <div className="space-y-2">
              <Label>Активные колонки:</Label>
              <div className="space-y-2">
                {customFields.map((field: CustomField) => (
                  <div
                    key={field.name}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div>
                      <p className="font-medium">{field.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Тип: {field.type === "text" ? "Текст" : field.type === "number" ? "Число" : "Дата"}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeFieldMutation.mutate(field.name)}
                      disabled={removeFieldMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {customFields.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">
              Пока нет дополнительных колонок. Добавьте первую колонку выше.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
