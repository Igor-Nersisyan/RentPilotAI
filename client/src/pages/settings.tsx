import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Download, Bell, Calendar, DollarSign, Sheet, Save, Edit2 } from "lucide-react";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { exportToCSV, exportToJSON, exportToHTML, exportToPDF, exportToExcel } from "@/lib/export-utils";
import type { Property } from "@shared/schema";

function formatDate(date: Date, format: string): string {
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  switch(format) {
    case 'dd.MM.yyyy':
      return `${day}.${month}.${year}`;
    case 'yyyy-MM-dd':
      return `${year}-${month}-${day}`;
    case 'dd/MM/yyyy':
      return `${day}/${month}/${year}`;
    default:
      return `${day}.${month}.${year}`;
  }
}

export default function Settings() {
  const { toast } = useToast();
  
  const { data: userSettings, isLoading } = useQuery({
    queryKey: ["/api/user-settings"],
  });

  const { data: appSettings } = useQuery({
    queryKey: ["/api/app-settings"],
  });

  const { data: properties = [] } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });

  const [currency, setCurrency] = useState("RUB");
  const [dateFormat, setDateFormat] = useState("dd.MM.yyyy");
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [overdueAlerts, setOverdueAlerts] = useState(true);
  const [columnVisibility, setColumnVisibility] = useState({
    address: true,
    tenant: true,
    rent: true,
    status: true,
    date: true,
    notes: true,
  });
  const [editingColumnName, setEditingColumnName] = useState<string | null>(null);
  const [columnEditName, setColumnEditName] = useState("");
  const [columnEditFormat, setColumnEditFormat] = useState<"text" | "number" | "date" | "money">("text");
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [customFields, setCustomFields] = useState<any[]>([]);

  // Update customFields from userSettings
  useEffect(() => {
    if (userSettings?.customFields) {
      setCustomFields(userSettings.customFields);
    }
  }, [userSettings]);

  // Initialize visible columns with all custom fields by default
  useEffect(() => {
    if (appSettings && customFields.length > 0) {
      const allCustom: Record<string, boolean> = {};
      customFields.forEach((field: any) => {
        allCustom[field.name] = true;
      });
      const newVisible = appSettings.columnVisibility || {
        address: true,
        tenant: true,
        rent: true,
        status: true,
        date: true,
        notes: true,
        ...allCustom,
      };
      setColumnVisibility(newVisible);
      setCurrency(appSettings.currency || "RUB");
      setDateFormat(appSettings.dateFormat || "dd.MM.yyyy");
      setNotificationsEnabled(appSettings.notificationsEnabled !== false);
      setOverdueAlerts(appSettings.overdueAlerts !== false);
    } else if (customFields.length > 0 && !appSettings?.columnVisibility) {
      const allCustom: Record<string, boolean> = {};
      customFields.forEach((field: any) => {
        allCustom[field.name] = true;
      });
      setColumnVisibility(prev => ({ ...prev, ...allCustom }));
    }
  }, [appSettings, customFields]);

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/app-settings", {
        currency,
        dateFormat,
        notificationsEnabled,
        overdueAlerts,
        visibleColumns: columnVisibility,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/app-settings"] });
      toast({
        title: "Настройки сохранены",
        description: "Ваши параметры были успешно обновлены",
      });
      localStorage.setItem("appSettings", JSON.stringify({
        currency,
        dateFormat,
        notificationsEnabled,
        overdueAlerts,
        columnVisibility,
      }));
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Настройки</h1>
        <p className="text-muted-foreground mt-2">
          Настройте приложение под свои нужды
        </p>
      </div>

      {/* Google Sheets Integration */}
      <Card className="hover-elevate transition-all-smooth">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-950">
              <Sheet className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <CardTitle>Google Sheets</CardTitle>
              <CardDescription>Подключите таблицу для синхронизации данных</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <GoogleSheetsConnect />
        </CardContent>
      </Card>

      {/* Display Settings */}
      <Card className="hover-elevate transition-all-smooth">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-950">
              <DollarSign className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <CardTitle>Отображение</CardTitle>
              <CardDescription>Выберите валюту и формат данных</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="currency">Валюта</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="currency" data-testid="select-currency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RUB">RUB - Российский рубль (₽)</SelectItem>
                <SelectItem value="USD">USD - Доллар США ($)</SelectItem>
                <SelectItem value="EUR">EUR - Евро (€)</SelectItem>
                <SelectItem value="KZT">KZT - Казахстанский тенге (₸)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Текущая валюта: <span className="font-medium">{currency}</span> - суммы будут автоматически пересчитаны</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="dateFormat">Формат даты</Label>
            <Select value={dateFormat} onValueChange={setDateFormat}>
              <SelectTrigger id="dateFormat" data-testid="select-date-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dd.MM.yyyy">dd.MM.yyyy (01.12.2025)</SelectItem>
                <SelectItem value="yyyy-MM-dd">yyyy-MM-dd (2025-12-01)</SelectItem>
                <SelectItem value="dd/MM/yyyy">dd/MM/yyyy (01/12/2025)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Пример: <span className="font-medium">{formatDate(new Date(), dateFormat)}</span></p>
          </div>
        </CardContent>
      </Card>

      {/* Notifications Settings */}
      <Card className="hover-elevate transition-all-smooth">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950">
              <Bell className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <CardTitle>Уведомления</CardTitle>
              <CardDescription>Управляйте оповещениями о событиях</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between p-4 rounded-lg border border-card-border hover-elevate transition-all-smooth">
            <div className="flex-1">
              <Label className="text-base font-medium cursor-pointer">Включить уведомления</Label>
              <p className="text-sm text-muted-foreground mt-1">Получайте уведомления об важных событиях</p>
            </div>
            <Switch 
              checked={notificationsEnabled} 
              onCheckedChange={setNotificationsEnabled}
              data-testid="toggle-notifications"
            />
          </div>

          {notificationsEnabled && (
            <div className="flex items-center justify-between p-4 rounded-lg border border-card-border hover-elevate transition-all-smooth">
              <div className="flex-1">
                <Label className="text-base font-medium cursor-pointer">Оповещения о просрочках</Label>
                <p className="text-sm text-muted-foreground mt-1">Уведомлять об просроченных платежах</p>
              </div>
              <Switch 
                checked={overdueAlerts} 
                onCheckedChange={setOverdueAlerts}
                data-testid="toggle-overdue-alerts"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Data Export */}
      <Card className="hover-elevate transition-all-smooth">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-950">
              <Download className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <CardTitle>Экспорт данных</CardTitle>
              <CardDescription>Скачайте данные в различных форматах</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button 
            variant="outline" 
            className="w-full justify-start gap-2"
            data-testid="button-export-pdf"
            onClick={async () => {
              try {
                await exportToPDF({ 
                  properties: properties || [], 
                  format: "pdf",
                  filename: `properties_${new Date().toISOString().split('T')[0]}`,
                  visibleColumns: columnVisibility
                });
                toast({
                  title: "Экспорт завершён",
                  description: "Отчёт скачан в формате PDF",
                });
              } catch (error: any) {
                toast({
                  title: "Ошибка",
                  description: error.message,
                  variant: "destructive",
                });
              }
            }}
          >
            <Download className="h-4 w-4" />
            Экспортировать в PDF
          </Button>
          <Button 
            variant="outline" 
            className="w-full justify-start gap-2"
            data-testid="button-export-excel"
            onClick={() => {
              exportToExcel({ 
                properties: properties || [], 
                format: "xlsx",
                filename: `properties_${new Date().toISOString().split('T')[0]}`,
                visibleColumns: columnVisibility
              });
              toast({
                title: "Экспорт завершён",
                description: "Данные скачаны в формате Excel",
              });
            }}
          >
            <Download className="h-4 w-4" />
            Экспортировать в Excel
          </Button>
          <Button 
            variant="outline" 
            className="w-full justify-start gap-2"
            data-testid="button-export-csv"
            onClick={() => {
              exportToCSV({ 
                properties: properties || [], 
                format: "csv",
                filename: `properties_${new Date().toISOString().split('T')[0]}`,
                visibleColumns: columnVisibility
              });
              toast({
                title: "Экспорт завершён",
                description: "Данные скачаны в формате CSV",
              });
            }}
          >
            <Download className="h-4 w-4" />
            Экспортировать в CSV
          </Button>
          <p className="text-xs text-muted-foreground mt-4">
            Экспорт содержит все объекты, платежи и уведомления за выбранный период
          </p>
        </CardContent>
      </Card>

      {/* Column Configurator */}
      <Card className="hover-elevate transition-all-smooth">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-100 dark:bg-cyan-950">
              <Sheet className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div>
              <CardTitle>Видимые колонки таблицы</CardTitle>
              <CardDescription>Выберите какие колонки показывать в таблице объектов</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground mb-3">Основные колонки:</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-address" 
                checked={columnVisibility.address}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, address: Boolean(checked)})}
                data-testid="checkbox-col-address" 
              />
              <Label htmlFor="col-address" className="text-sm cursor-pointer">Адрес</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-tenant" 
                checked={columnVisibility.tenant}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, tenant: Boolean(checked)})}
                data-testid="checkbox-col-tenant" 
              />
              <Label htmlFor="col-tenant" className="text-sm cursor-pointer">Арендатор</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-rent" 
                checked={columnVisibility.rent}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, rent: Boolean(checked)})}
                data-testid="checkbox-col-rent" 
              />
              <Label htmlFor="col-rent" className="text-sm cursor-pointer">Аренда</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-status" 
                checked={columnVisibility.status}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, status: Boolean(checked)})}
                data-testid="checkbox-col-status" 
              />
              <Label htmlFor="col-status" className="text-sm cursor-pointer">Статус</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-date" 
                checked={columnVisibility.date}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, date: Boolean(checked)})}
                data-testid="checkbox-col-date" 
              />
              <Label htmlFor="col-date" className="text-sm cursor-pointer">Дата договора</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox 
                id="col-notes" 
                checked={columnVisibility.notes}
                onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, notes: Boolean(checked)})}
                data-testid="checkbox-col-notes" 
              />
              <Label htmlFor="col-notes" className="text-sm cursor-pointer">Примечания</Label>
            </div>
          </div>
          
          {customFields.length > 0 && (
            <>
              <p className="text-xs text-muted-foreground mb-3 mt-6">Пользовательские колонки:</p>
              <div className="grid grid-cols-2 gap-3">
                {customFields.map((field: any) => (
                  <div key={field.name} className="flex items-center justify-between gap-2 p-2 rounded border border-card-border">
                    <div className="flex items-center gap-2 flex-1">
                      <Checkbox 
                        id={`col-custom-${field.name}`}
                        checked={columnVisibility[field.name] ?? true}
                        onCheckedChange={(checked) => setColumnVisibility({...columnVisibility, [field.name]: Boolean(checked)})}
                        data-testid={`checkbox-col-custom-${field.name}`}
                      />
                      <Label htmlFor={`col-custom-${field.name}`} className="text-sm cursor-pointer flex-1">
                        {field.name}
                        <span className="text-xs text-muted-foreground ml-1">({field.type})</span>
                      </Label>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      onClick={() => {
                        setEditingColumnName(field.name);
                        setColumnEditName(field.name);
                        setColumnEditFormat(field.type);
                        setEditDialogOpen(true);
                      }}
                      data-testid={`button-edit-column-${field.name}`}
                    >
                      <Edit2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </>
          )}
          
          <p className="text-xs text-muted-foreground mt-4">Примечание: Эти настройки будут сохранены с остальными параметрами приложения</p>
        </CardContent>
      </Card>

      {/* Edit Column Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Редактировать колонку</DialogTitle>
            <DialogDescription>Измените название и формат колонки</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-column-name">Название колонки</Label>
              <Input
                id="edit-column-name"
                value={columnEditName}
                onChange={(e) => setColumnEditName(e.target.value)}
                placeholder="Название колонки"
                data-testid="input-edit-column-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-column-format">Формат данных</Label>
              <Select value={columnEditFormat} onValueChange={(val: any) => setColumnEditFormat(val)}>
                <SelectTrigger id="edit-column-format" data-testid="select-edit-column-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Текст</SelectItem>
                  <SelectItem value="number">Число</SelectItem>
                  <SelectItem value="money">Деньги (₽)</SelectItem>
                  <SelectItem value="date">Дата</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2 justify-end pt-4">
              <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
                Отмена
              </Button>
              <Button
                onClick={async () => {
                  if (editingColumnName && columnEditName) {
                    const updatedFields = customFields.map((f: any) => 
                      f.name === editingColumnName 
                        ? { ...f, name: columnEditName, type: columnEditFormat }
                        : f
                    );
                    
                    try {
                      // Save to backend
                      await apiRequest("POST", "/api/custom-fields", { customFields: updatedFields });
                      
                      setCustomFields(updatedFields);
                      
                      // Update visible columns to reflect name change
                      const newVisible = { ...columnVisibility };
                      if (newVisible[editingColumnName] && editingColumnName !== columnEditName) {
                        delete newVisible[editingColumnName];
                        newVisible[columnEditName] = true;
                      }
                      setColumnVisibility(newVisible);
                      setEditDialogOpen(false);
                      
                      toast({
                        title: "Колонка обновлена",
                        description: `Колонка переименована на "${columnEditName}"`,
                      });
                      
                      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
                    } catch (error: any) {
                      toast({
                        title: "Ошибка",
                        description: error.message,
                        variant: "destructive",
                      });
                    }
                  }
                }}
                data-testid="button-save-column-edit"
              >
                Сохранить
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Account Info */}
      <Card className="border-dashed hover-elevate transition-all-smooth">
        <CardHeader>
          <CardTitle className="text-base">Информация об аккаунте</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex justify-between items-center py-2 border-b border-card-border">
            <span className="text-sm text-muted-foreground">Версия приложения</span>
            <span className="text-sm font-medium">1.0.0</span>
          </div>
          <div className="flex justify-between items-center py-2">
            <span className="text-sm text-muted-foreground">Последнее обновление</span>
            <span className="text-sm font-medium">Сегодня</span>
          </div>
        </CardContent>
      </Card>

      {/* Save Settings Button */}
      <div className="flex justify-end">
        <Button
          size="lg"
          className="gap-2 bg-green-600 hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-700 text-white"
          onClick={() => saveSettingsMutation.mutate()}
          disabled={saveSettingsMutation.isPending}
          data-testid="button-save-settings"
        >
          <Save className="h-4 w-4" />
          {saveSettingsMutation.isPending ? "Сохранение..." : "Сохранить настройки"}
        </Button>
      </div>
    </div>
  );
}