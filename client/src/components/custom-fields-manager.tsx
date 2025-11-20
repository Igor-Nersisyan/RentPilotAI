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
  const { toast } = useToast();
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<"text" | "number" | "date">("text");

  const { data: userSettings, isLoading: isLoadingSettings } = useQuery<UserSettings>({
    queryKey: ["/api/user-settings", DEMO_USER_ID],
  });

  const customFields = userSettings?.customFields || [];

  const addFieldMutation = useMutation({
    mutationFn: async (field: CustomField) => {
      const updatedFields = [...customFields, field];
      const res = await apiRequest("POST", `/api/custom-fields/${DEMO_USER_ID}`, { customFields: updatedFields });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings", DEMO_USER_ID] });
      toast({ title: "Поле добавлено успешно" });
      setNewFieldName("");
      setNewFieldType("text");
    },
    onError: () => {
      toast({ title: "Ошибка добавления поля", variant: "destructive" });
    },
  });

  const removeFieldMutation = useMutation({
    mutationFn: async (fieldName: string) => {
      const updatedFields = customFields.filter((f) => f.name !== fieldName);
      const res = await apiRequest("POST", `/api/custom-fields/${DEMO_USER_ID}`, { customFields: updatedFields });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings", DEMO_USER_ID] });
      toast({ title: "Поле удалено успешно" });
    },
    onError: () => {
      toast({ title: "Ошибка удаления поля", variant: "destructive" });
    },
  });

  const handleAddField = () => {
    if (!newFieldName.trim()) {
      toast({ title: "Введите название поля", variant: "destructive" });
      return;
    }
    if (customFields.some((f) => f.name === newFieldName.trim())) {
      toast({ title: "Поле с таким названием уже существует", variant: "destructive" });
      return;
    }
    addFieldMutation.mutate({ name: newFieldName.trim(), type: newFieldType });
  };

  return (
    <Card data-testid="card-custom-fields">
      <CardHeader>
        <div className="flex items-center gap-2">
          <List className="h-5 w-5 text-muted-foreground" />
          <CardTitle>Дополнительные поля</CardTitle>
        </div>
        <CardDescription>
          Добавьте пользовательские поля для вашей таблицы, например "Количество жильцов" или "Номер счетчика"
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-4">
          <div className="flex gap-2">
            <div className="flex-1 space-y-2">
              <Label htmlFor="field-name">Название поля</Label>
              <Input
                id="field-name"
                data-testid="input-field-name"
                placeholder="Например: Количество жильцов"
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddField();
                  }
                }}
              />
            </div>
            <div className="w-40 space-y-2">
              <Label htmlFor="field-type">Тип</Label>
              <Select value={newFieldType} onValueChange={(v) => setNewFieldType(v as any)}>
                <SelectTrigger id="field-type" data-testid="select-field-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Текст</SelectItem>
                  <SelectItem value="number">Число</SelectItem>
                  <SelectItem value="date">Дата</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button
                data-testid="button-add-field"
                onClick={handleAddField}
                disabled={addFieldMutation.isPending}
              >
                <Plus className="h-4 w-4 mr-2" />
                Добавить
              </Button>
            </div>
          </div>

          {isLoadingSettings ? (
            <div className="text-sm text-muted-foreground">Загрузка...</div>
          ) : customFields.length > 0 ? (
            <div className="space-y-2">
              <h4 className="font-medium text-sm">Активные поля:</h4>
              <div className="space-y-2">
                {customFields.map((field) => (
                  <div
                    key={field.name}
                    className="flex items-center justify-between p-3 rounded-md border"
                    data-testid={`field-item-${field.name}`}
                  >
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="font-medium">{field.name}</p>
                        <p className="text-sm text-muted-foreground">
                          Тип: {field.type === "text" ? "Текст" : field.type === "number" ? "Число" : "Дата"}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      data-testid={`button-remove-${field.name}`}
                      onClick={() => removeFieldMutation.mutate(field.name)}
                      disabled={removeFieldMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              Пока нет дополнительных полей. Добавьте первое поле выше.
            </div>
          )}
        </div>

        <div className="bg-muted p-4 rounded-md">
          <p className="text-sm font-medium mb-1">💡 Как это работает:</p>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• Добавьте поля, которые важны для вашего бизнеса</li>
            <li>• При настройке соответствия колонок они появятся в списке для выбора</li>
            <li>• Данные из этих полей будут доступны в таблице и аналитике</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
