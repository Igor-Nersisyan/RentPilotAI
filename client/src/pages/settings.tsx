import { Settings as SettingsIcon, Sheet, Database, Plus, Trash2, List, FileSpreadsheet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useState } from "react";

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

export default function SettingsPage() {
  const { toast } = useToast();
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<"text" | "number" | "date">("text");

  const { data: userSettings, isLoading: isLoadingSettings } = useQuery<UserSettings>({
    queryKey: ["/api/user-settings"],
  });

  const customFields = userSettings?.customFields || [];

  const addFieldMutation = useMutation({
    mutationFn: async (field: CustomField) => {
      const updatedFields = [...customFields, field];
      return apiRequest("POST", "/api/custom-fields", { customFields: updatedFields });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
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
      return apiRequest("POST", "/api/custom-fields", { customFields: updatedFields });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      toast({ title: "Поле удалено успешно" });
    },
    onError: () => {
      toast({ title: "Ошибка удаления поля", variant: "destructive" });
    },
  });

  const createTemplateMutation = useMutation({
    mutationFn: async () => {
      const userId = userSettings?.userId || "demo-user";
      return apiRequest("POST", `/api/google-sheets/create-template/${userId}`, {});
    },
    onSuccess: (data: { id: string; name: string; url: string }) => {
      const userId = userSettings?.userId || "demo-user";
      queryClient.invalidateQueries({ queryKey: [`/api/google-sheets/list/${userId}`] });
      toast({
        title: "Таблица создана!",
        description: `Создана таблица "${data.name}". Теперь выберите её для подключения.`,
      });
    },
    onError: () => {
      toast({
        title: "Ошибка создания таблицы",
        description: "Не удалось создать шаблонную таблицу",
        variant: "destructive",
      });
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
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-settings">
          Настройки
        </h1>
        <p className="text-muted-foreground">
          Управление подключениями и настройками системы
        </p>
      </div>

      <Tabs defaultValue="sheets" className="space-y-4">
        <TabsList data-testid="tabs-settings">
          <TabsTrigger value="sheets" data-testid="tab-sheets">
            <Sheet className="h-4 w-4 mr-2" />
            Google Sheets
          </TabsTrigger>
          <TabsTrigger value="custom-fields" data-testid="tab-custom-fields">
            <List className="h-4 w-4 mr-2" />
            Доп. поля
          </TabsTrigger>
          <TabsTrigger value="general" data-testid="tab-general">
            <SettingsIcon className="h-4 w-4 mr-2" />
            Общие
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sheets" className="space-y-4">
          <Card data-testid="card-sheets-connection">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sheet className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Подключение к Google Sheets</CardTitle>
              </div>
              <CardDescription>
                Подключите свою таблицу Google Sheets для хранения данных об объектах недвижимости
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GoogleSheetsConnect />
            </CardContent>
          </Card>

          <Card data-testid="card-sheets-info">
            <CardHeader>
              <CardTitle>Требования к таблице</CardTitle>
              <CardDescription>
                Ваша Google Sheets таблица должна содержать следующие данные
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <h4 className="font-medium mb-2">Обязательные колонки:</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Адрес объекта (например: "ул. Вертковская, 20, Новосибирск")</li>
                    <li>Арендатор (ФИО или название компании)</li>
                    <li>Дата договора</li>
                    <li>Сумма аренды (в рублях)</li>
                    <li>Срок оплаты (дата следующего платежа)</li>
                    <li>Статус оплаты (оплачено/ожидается/просрочено)</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-medium mb-2">Дополнительные колонки:</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Последняя оплата (дата)</li>
                    <li>Примечания</li>
                  </ul>
                </div>

                <div className="bg-muted p-4 rounded-md">
                  <p className="text-sm font-medium mb-1">💡 Подсказка:</p>
                  <p className="text-sm text-muted-foreground">
                    После подключения таблицы система автоматически определит соответствие колонок
                    с помощью AI. Вы сможете скорректировать маппинг вручную, если потребуется.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card data-testid="card-template-creation">
            <CardHeader>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Создать таблицу по шаблону</CardTitle>
              </div>
              <CardDescription>
                Создайте новую Google Sheets таблицу с готовой структурой колонок для управления арендой
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="text-sm text-muted-foreground space-y-2">
                  <p>Будет создана таблица со следующими колонками:</p>
                  <ul className="list-disc list-inside pl-2 space-y-1">
                    <li>ID, Address, Tenant</li>
                    <li>Contract Date, Rent Amount</li>
                    <li>Payment Due Date, Payment Status</li>
                    <li>Last Payment, Notes</li>
                  </ul>
                </div>
                <Button
                  data-testid="button-create-template"
                  onClick={() => createTemplateMutation.mutate()}
                  disabled={createTemplateMutation.isPending}
                  className="w-full"
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2" />
                  {createTemplateMutation.isPending ? "Создание..." : "Создать таблицу"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="custom-fields" className="space-y-4">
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
        </TabsContent>

        <TabsContent value="general" className="space-y-4">
          <Card data-testid="card-general-info">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Информация о системе</CardTitle>
              </div>
              <CardDescription>
                Общая информация об AI-системе управления арендой
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <h4 className="font-medium">AI-возможности</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Обработка текстовых команд (GPT-5)</li>
                    <li>Распознавание голосовых команд (AssemblyAI)</li>
                    <li>Распознавание документов (GPT-5 Vision)</li>
                    <li>Автоматическое обновление Google Sheets</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h4 className="font-medium">Интеграции</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Google Sheets API (OAuth 2.0)</li>
                    <li>OpenAI API (GPT-5)</li>
                    <li>AssemblyAI API</li>
                    <li>OpenStreetMap (геокодирование)</li>
                  </ul>
                </div>
              </div>

              <div className="bg-muted p-4 rounded-md">
                <h4 className="font-medium mb-2">Безопасность данных</h4>
                <p className="text-sm text-muted-foreground">
                  Все данные хранятся в вашей Google Sheets таблице. Система использует OAuth 2.0
                  для безопасного доступа и автоматического обновления токенов. Токены доступа
                  хранятся в зашифрованной базе данных PostgreSQL.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-medium">Версия системы</h4>
                <p className="text-sm text-muted-foreground">
                  v1.0.0 - AI-Управляющий арендой помещений
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
