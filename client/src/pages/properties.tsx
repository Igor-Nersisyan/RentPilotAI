import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { RefreshCw, Table as TableIcon, Info, Plus, Pencil, Trash2, Columns, Trash, ArrowUpDown, Search, CheckCircle2, Tag as TagIcon } from "lucide-react";
import { convertCurrency } from "@/lib/currency-converter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { queryClient } from "@/lib/queryClient";
import { PropertyDialog } from "@/components/property-dialog";
import { PropertyDetails } from "@/components/property-details";
import { TagsManager } from "@/components/tags-manager";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface Property {
  id: string;
  address: string;
  tenant: string;
  contractDate: string;
  rentAmount: number;
  paymentDueDate: string;
  paymentStatus: "paid" | "pending" | "overdue";
  daysOverdue?: number;
  lastPaymentDate?: string;
  notes?: string;
  customFields?: Record<string, any>;
}

interface CustomField {
  name: string;
  type: "text" | "number" | "date" | "money";
}

export default function PropertiesPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [propertyToDelete, setPropertyToDelete] = useState<string | null>(null);
  const [columnDialogOpen, setColumnDialogOpen] = useState(false);
  const [newColumnName, setNewColumnName] = useState("");
  const [newColumnType, setNewColumnType] = useState<"text" | "number" | "date" | "money">("text");
  const [clearAllDialogOpen, setClearAllDialogOpen] = useState(false);
  const [columnsDialogOpen, setColumnsDialogOpen] = useState(false);
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({
    address: true,
    tenant: true,
    rent: true,
    status: true,
    date: true,
    notes: true,
  });
  const [sortBy, setSortBy] = useState<string>("address");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | "all">("all");
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [detailedProperty, setDetailedProperty] = useState<Property | null>(null);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const { toast } = useToast();

  const { data: properties, isLoading, error } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
    refetchInterval: 30000, // Auto-refresh every 30 seconds
  });

  const { data: userSettings } = useQuery({
    queryKey: ["/api/user-settings"],
  });

  // Helper function to recalculate payment status based on current date
  const recalculatePaymentStatus = (property: Property): "paid" | "pending" | "overdue" => {
    if (property.paymentStatus === "paid") {
      return "paid";
    }
    
    if (!property.paymentDueDate) {
      return "pending";
    }
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const dueDate = new Date(property.paymentDueDate);
    dueDate.setHours(0, 0, 0, 0);
    
    const diffTime = today.getTime() - dueDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays > 0) {
      return "overdue";
    }
    
    return "pending";
  };

  const { data: appSettings } = useQuery({
    queryKey: ["/api/app-settings"],
  });

  const { data: allPropertyTags = {} } = useQuery({
    queryKey: ["/api/property-tags"],
    queryFn: async () => {
      if (!properties) return {};
      const tags: Record<string, any[]> = {};
      for (const prop of properties) {
        try {
          const response = await fetch(`/api/property-tags/${prop.id}`);
          tags[prop.id] = response.ok ? await response.json() : [];
        } catch (e) {
          tags[prop.id] = [];
        }
      }
      return tags;
    },
    enabled: !!properties,
  });

  const customFields = (userSettings as any)?.customFields || [];
  const currentCurrency = (appSettings as any)?.currency || "RUB";
  
  // Sync loaded columns to local state - ensure all columns are visible by default
  useEffect(() => {
    // Build default visibility for all columns (standard + custom fields)
    const allColumns: Record<string, boolean> = {
      address: true,
      tenant: true,
      rent: true,
      status: true,
      date: true,
      notes: true,
    };
    
    // Add all custom fields as visible by default
    customFields.forEach((field: CustomField) => {
      allColumns[field.name] = true;
    });
    
    if (appSettings) {
      const loaded = (appSettings as any)?.columnVisibility;
      if (loaded && Object.keys(loaded).length > 0) {
        // Merge loaded settings with defaults to ensure new columns are visible
        setColumnVisibility({ ...allColumns, ...loaded });
      } else {
        // No saved settings - use all visible
        setColumnVisibility(allColumns);
      }
    } else {
      // App settings not loaded yet - use all visible
      setColumnVisibility(allColumns);
    }
  }, [appSettings?.columnVisibility, JSON.stringify(customFields)]);

  // Calculate days until payment due
  const getDaysUntilDue = (dueDate: string): number => {
    if (!dueDate) return Infinity;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);
    return Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+N: New property
      if (e.ctrlKey && e.key === 'n') {
        e.preventDefault();
        handleAddProperty();
      }
      // Ctrl+F: Focus search
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        document.querySelector('[data-testid="input-search-properties"]')?.focus();
      }
      // Ctrl+M: Mark all pending as paid
      if (e.ctrlKey && e.key === 'm') {
        e.preventDefault();
        const markBtn = document.querySelector('[data-testid="button-mark-all-paid"]') as HTMLButtonElement;
        markBtn?.click();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [properties]);

  // Filter and sort properties
  const filteredAndSortedProperties = properties ? [...properties]
    .filter(p => {
      const matchSearch = searchQuery === "" || 
        p.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.tenant.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = statusFilter === "all" || p.paymentStatus === statusFilter;
      const matchTag = !selectedTagId || (allPropertyTags[p.id] || []).some((t: any) => t.id === selectedTagId);
      return matchSearch && matchStatus && matchTag;
    })
    .sort((a, b) => {
      let aVal: any = a[sortBy as keyof Property] || "";
      let bVal: any = b[sortBy as keyof Property] || "";
      
      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortOrder === "asc" ? aVal - bVal : bVal - aVal;
      }
      
      const aStr = String(aVal).toLowerCase();
      const bStr = String(bVal).toLowerCase();
      const cmp = aStr.localeCompare(bStr, "ru");
      return sortOrder === "asc" ? cmp : -cmp;
    }) : [];

  const deleteMutation = useMutation({
    mutationFn: async (propertyId: string) => {
      const response = await fetch(`/api/properties/${propertyId}`, {
        method: "DELETE",
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Не удалось удалить объект");
      }
      
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] });
      toast({
        title: "Объект удален",
        description: "Объект успешно удален из таблицы",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addColumnMutation = useMutation({
    mutationFn: async (field: CustomField) => {
      const updatedFields = [...customFields, field];
      const response = await fetch(`/api/custom-fields`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customFields: updatedFields }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Не удалось добавить колонку");
      }
      
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      setNewColumnName("");
      setNewColumnType("text");
      setColumnDialogOpen(false);
      toast({
        title: "Колонка добавлена",
        description: "Новая колонка добавлена в таблицу",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removeColumnMutation = useMutation({
    mutationFn: async (fieldName: string) => {
      const updatedFields = customFields.filter((f: CustomField) => f.name !== fieldName);
      const response = await fetch(`/api/custom-fields`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customFields: updatedFields }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Не удалось удалить колонку");
      }
      
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      toast({
        title: "Колонка удалена",
        description: "Колонка удалена из таблицы",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const clearAllMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/properties/clear-all`, {
        method: "POST",
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Не удалось очистить таблицу");
      }
      
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] });
      setClearAllDialogOpen(false);
      toast({
        title: "Таблица очищена",
        description: `${data.deletedCount || 0} объектов удалено`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleRefresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] }),
    ]);
    
    toast({
      title: "✓ Обновлено",
      description: "Данные успешно обновлены",
    });
  };

  const handleAddProperty = () => {
    setSelectedProperty(null);
    setDialogOpen(true);
  };

  const handleEditProperty = (property: Property) => {
    setSelectedProperty(property);
    setDialogOpen(true);
  };

  const handleDeleteProperty = (propertyId: string) => {
    setPropertyToDelete(propertyId);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (propertyToDelete) {
      deleteMutation.mutate(propertyToDelete);
      setDeleteDialogOpen(false);
      setPropertyToDelete(null);
    }
  };

  const handleSaveColumnVisibility = async () => {
    try {
      const response = await fetch("/api/app-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibleColumns: columnVisibility }),
      });
      if (!response.ok) throw new Error("Не удалось сохранить настройки");
      
      queryClient.invalidateQueries({ queryKey: ["/api/app-settings"] });
      setColumnsDialogOpen(false);
      toast({
        title: "Настройки сохранены",
        description: "Видимость колонок обновлена",
      });
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleAddColumn = () => {
    if (!newColumnName.trim()) {
      toast({
        title: "Ошибка",
        description: "Введите название колонки",
        variant: "destructive",
      });
      return;
    }

    if (customFields.some((f: CustomField) => f.name === newColumnName)) {
      toast({
        title: "Ошибка",
        description: "Колонка с таким названием уже существует",
        variant: "destructive",
      });
      return;
    }

    addColumnMutation.mutate({
      name: newColumnName,
      type: newColumnType,
    });
  };

  const getPaymentStatusBadge = (status: string) => {
    switch (status) {
      case "paid":
        return <Badge variant="default" data-testid={`badge-status-paid`}>Оплачено</Badge>;
      case "overdue":
        return <Badge variant="destructive" data-testid={`badge-status-overdue`}>Просрочено</Badge>;
      default:
        return <Badge variant="secondary" data-testid={`badge-status-pending`}>Ожидается</Badge>;
    }
  };

  const formatCurrency = (amount: number) => {
    const convertedAmount = convertCurrency(amount, "RUB", currentCurrency);
    const currencyCode = currentCurrency;
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 0,
    }).format(convertedAmount);
  };

  const dateFormatSetting = (appSettings as any)?.dateFormat || "dd.MM.yyyy";

  const formatDate = (dateString: string) => {
    try {
      if (!dateString || dateString.trim() === "") return "—";
      
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return "—";
      
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();

      switch(dateFormatSetting) {
        case 'dd.MM.yyyy':
          return `${day}.${month}.${year}`;
        case 'yyyy-MM-dd':
          return `${year}-${month}-${day}`;
        case 'dd/MM/yyyy':
          return `${day}/${month}/${year}`;
        default:
          return `${day}.${month}.${year}`;
      }
    } catch {
      return "—";
    }
  };

  if (error) {
    const errorData = (error as any)?.body || {};
    const errorMessage = errorData.error || (error as any)?.message || "Не удалось загрузить данные";
    const errorDetails = errorData.details;
    
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-properties">Объекты недвижимости</h1>
            <p className="text-muted-foreground">Просмотр данных из Google Sheets</p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Ошибка загрузки</CardTitle>
            <CardDescription>{errorMessage}</CardDescription>
          </CardHeader>
          <CardContent>
            {errorDetails && (
              <Alert className="mb-4">
                <AlertDescription className="text-xs font-mono">
                  {errorDetails}
                </AlertDescription>
              </Alert>
            )}
            <p className="text-sm text-muted-foreground mb-4">
              Пожалуйста, убедитесь что вы:
            </p>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-2 mb-4">
              <li>Подключили Google Sheets через настройки</li>
              <li>Выбрали таблицу для работы</li>
              <li>Настроили соответствие полей</li>
            </ul>
            <div className="flex gap-2">
              <Button onClick={handleRefresh} data-testid="button-retry">
                Попробовать снова
              </Button>
              <Button variant="outline" onClick={() => window.location.href = '/settings'}>
                Перейти в настройки
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-properties">Объекты недвижимости</h1>
            <p className="text-muted-foreground">
              Живая таблица с данными из Google Sheets
              {properties && ` • ${properties.length} объектов${filteredAndSortedProperties.length !== properties.length ? ` • ${filteredAndSortedProperties.length} видно` : ""}`}
            </p>
            {properties && (
              <div className="flex gap-4 mt-2 text-sm">
                <span className="text-green-600 dark:text-green-400">✓ Оплачено: {properties.filter(p => p.paymentStatus === "paid").length}</span>
                <span className="text-amber-600 dark:text-amber-400">⏱ Ожидание: {properties.filter(p => p.paymentStatus === "pending").length}</span>
                <span className="text-red-600 dark:text-red-400">⚠ Просрочено: {properties.filter(p => p.paymentStatus === "overdue").length}</span>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => setColumnDialogOpen(true)}
              variant="outline"
              data-testid="button-add-column"
            >
              <Columns className="h-4 w-4 mr-2" />
              Добавить колонку
            </Button>
            <Button
              onClick={handleAddProperty}
              variant="default"
              data-testid="button-add-property"
              title="Ctrl+N"
            >
              <Plus className="h-4 w-4 mr-2" />
              Добавить объект <span className="text-xs ml-2 opacity-60">(Ctrl+N)</span>
            </Button>
            <Button
              onClick={() => setColumnsDialogOpen(true)}
              variant="outline"
              size="sm"
              data-testid="button-column-configurator"
            >
              <Columns className="h-4 w-4 mr-2" />
              Колонки
            </Button>
            {selectedIds.size > 0 && (
              <Button
                onClick={async () => {
                  try {
                    for (const id of selectedIds) {
                      await fetch(`/api/properties/${id}`, { method: "DELETE" });
                    }
                    queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
                    queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
                    setSelectedIds(new Set());
                    toast({
                      title: "Объекты удалены",
                      description: `Удалено ${selectedIds.size} объектов`,
                    });
                  } catch (error: any) {
                    toast({
                      title: "Ошибка",
                      description: error.message,
                      variant: "destructive",
                    });
                  }
                }}
                variant="destructive"
                size="sm"
                data-testid="button-bulk-delete"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Удалить ({selectedIds.size})
              </Button>
            )}
            <Button
              onClick={() => setClearAllDialogOpen(true)}
              variant="outline"
              disabled={!properties || properties.length === 0 || clearAllMutation.isPending}
              data-testid="button-clear-all"
            >
              <Trash className="h-4 w-4 mr-2" />
              Очистить таблицу
            </Button>
            <Button
              onClick={handleRefresh}
              disabled={isLoading}
              variant="outline"
              data-testid="button-refresh"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
              Обновить
            </Button>
          </div>
        </div>

        {/* Search and Filter Bar */}
        <div className="flex gap-3 flex-wrap items-center">
          <div className="flex-1 min-w-64 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Поиск по адресу или арендатору... (Ctrl+F)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
              data-testid="input-search-properties"
            />
          </div>
          
          {/* Quick Filter Buttons */}
          <div className="flex gap-1">
            <Button
              variant={statusFilter === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("all")}
              data-testid="button-filter-all"
            >
              Все ({properties?.length ?? 0})
            </Button>
            <Button
              variant={statusFilter === "paid" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("paid")}
              data-testid="button-filter-paid"
              className={statusFilter === "paid" ? "bg-green-600 hover:bg-green-700" : ""}
            >
              Оплачено ({properties?.filter(p => p.paymentStatus === "paid").length ?? 0})
            </Button>
            <Button
              variant={statusFilter === "pending" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("pending")}
              data-testid="button-filter-pending"
              className={statusFilter === "pending" ? "bg-amber-600 hover:bg-amber-700" : ""}
            >
              Ожидание ({properties?.filter(p => p.paymentStatus === "pending").length ?? 0})
            </Button>
            <Button
              variant={statusFilter === "overdue" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("overdue")}
              data-testid="button-filter-overdue"
              className={statusFilter === "overdue" ? "bg-red-600 hover:bg-red-700" : ""}
            >
              Просрочено ({properties?.filter(p => p.paymentStatus === "overdue").length ?? 0})
            </Button>
          </div>

          {/* Tags Filter */}
          <TagsManager onTagSelect={setSelectedTagId} selectedTagId={selectedTagId} />

          {/* Mark All Pending as Paid */}
          {properties && properties.some(p => p.paymentStatus === "pending") && (
            <Button
              onClick={async () => {
                try {
                  const moscowToday = new Date(new Date().getTime() + 3*60*60*1000);
                  const moscowDate = moscowToday.toISOString().split('T')[0];
                  const nextMonthDate = new Date(moscowToday.getFullYear(), moscowToday.getMonth() + 1, moscowToday.getDate()).toISOString().split('T')[0];
                  
                  const pendingProps = properties.filter(p => p.paymentStatus === "pending");
                  for (const prop of pendingProps) {
                    await fetch(`/api/properties/${prop.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ paymentStatus: "paid", lastPaymentDate: moscowDate, paymentDueDate: nextMonthDate }),
                    });
                  }
                  queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
                  queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
                  toast({
                    title: "Платежи отмечены",
                    description: `${pendingProps.length} платежей отмечено как оплачено, следующий платёж через месяц`,
                  });
                } catch (error: any) {
                  toast({
                    title: "Ошибка",
                    description: error.message,
                    variant: "destructive",
                  });
                }
              }}
              size="sm"
              className="bg-green-600 hover:bg-green-700 whitespace-nowrap"
              data-testid="button-mark-all-paid"
              title="Ctrl+M"
            >
              ✓ Все ожидающие оплачены <span className="text-xs ml-1 opacity-60">(Ctrl+M)</span>
            </Button>
          )}
        </div>
      </div>

      <Alert data-testid="alert-address-format">
        <Info className="h-4 w-4" />
        <AlertDescription>
          <strong>Формат адресов для отображения на карте:</strong> Используйте формат{" "}
          <code className="text-sm bg-muted px-1 py-0.5 rounded">ул. Название, номер дома, Город</code>
          {" "}(например: "ул. Вертковская, 20, Новосибирск"). Индекс и область указывать не обязательно — система автоматически их удалит.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <TableIcon className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Данные из Google Sheets</CardTitle>
          </div>
          <CardDescription>
            Таблица автоматически обновляется каждые 30 секунд
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" data-testid={`skeleton-row-${i}`} />
              ))}
            </div>
          ) : properties && properties.length > 0 ? (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === filteredAndSortedProperties.length && filteredAndSortedProperties.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(new Set(filteredAndSortedProperties.map(p => p.id)));
                          } else {
                            setSelectedIds(new Set());
                          }
                        }}
                        data-testid="checkbox-select-all"
                        className="cursor-pointer"
                      />
                    </TableHead>
                    {columnVisibility.address && (
                      <TableHead 
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => {
                          if (sortBy === "address") {
                            setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                          } else {
                            setSortBy("address");
                            setSortOrder("asc");
                          }
                        }}
                      >
                        <div className="flex items-center gap-1">
                          Адрес
                          {sortBy === "address" && <ArrowUpDown className="h-4 w-4" />}
                        </div>
                      </TableHead>
                    )}
                    {columnVisibility.tenant && (
                      <TableHead 
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => {
                          if (sortBy === "tenant") {
                            setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                          } else {
                            setSortBy("tenant");
                            setSortOrder("asc");
                          }
                        }}
                      >
                        <div className="flex items-center gap-1">
                          Арендатор
                          {sortBy === "tenant" && <ArrowUpDown className="h-4 w-4" />}
                        </div>
                      </TableHead>
                    )}
                    {columnVisibility.date && (
                      <TableHead 
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => {
                          if (sortBy === "contractDate") {
                            setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                          } else {
                            setSortBy("contractDate");
                            setSortOrder("asc");
                          }
                        }}
                      >
                        <div className="flex items-center gap-1">
                          Дата договора
                          {sortBy === "contractDate" && <ArrowUpDown className="h-4 w-4" />}
                        </div>
                      </TableHead>
                    )}
                    {columnVisibility.rent && (
                      <TableHead 
                        className="text-right cursor-pointer hover:bg-muted/50"
                        onClick={() => {
                          if (sortBy === "rentAmount") {
                            setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                          } else {
                            setSortBy("rentAmount");
                            setSortOrder("asc");
                          }
                        }}
                      >
                        <div className="flex items-center justify-end gap-1">
                          Сумма аренды
                          {sortBy === "rentAmount" && <ArrowUpDown className="h-4 w-4" />}
                        </div>
                      </TableHead>
                    )}
                    <TableHead>Дата платежа</TableHead>
                    {columnVisibility.status && <TableHead>Статус</TableHead>}
                    <TableHead>Последний платеж</TableHead>
                    {columnVisibility.notes && <TableHead>Примечания</TableHead>}
                    <TableHead>Теги</TableHead>
                    {customFields.map((field: CustomField) => (
                      <TableHead key={field.name}>
                        <div className="flex items-center gap-1">
                          {field.name}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-5 w-5"
                            onClick={() => removeColumnMutation.mutate(field.name)}
                            disabled={removeColumnMutation.isPending}
                          >
                            <Trash2 className="h-3 w-3 text-destructive" />
                          </Button>
                        </div>
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAndSortedProperties.map((property, idx) => {
                    const actualStatus = recalculatePaymentStatus(property);
                    return (
                    <TableRow 
                      key={property.id} 
                      data-testid={`row-property-${property.id}`}
                      className={`hover-elevate ${
                        selectedIds.has(property.id) 
                          ? "bg-green-100 dark:bg-green-950"
                          : actualStatus === "overdue" 
                          ? "bg-red-50 dark:bg-red-950" 
                          : actualStatus === "pending" && getDaysUntilDue(property.paymentDueDate) <= 7 && getDaysUntilDue(property.paymentDueDate) > 0
                          ? "bg-yellow-50 dark:bg-yellow-950"
                          : idx % 2 === 0 
                          ? "bg-muted/20 hover:bg-muted/40" 
                          : "hover:bg-muted/20"
                      }`}
                    >
                      <TableCell className="w-12">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(property.id)}
                          onChange={(e) => {
                            const newSelected = new Set(selectedIds);
                            if (e.target.checked) {
                              newSelected.add(property.id);
                            } else {
                              newSelected.delete(property.id);
                            }
                            setSelectedIds(newSelected);
                          }}
                          data-testid={`checkbox-select-${property.id}`}
                          className="cursor-pointer"
                        />
                      </TableCell>
                      {columnVisibility.address && (
                        <TableCell 
                          className="font-medium cursor-pointer hover:text-green-600 dark:hover:text-green-400 hover:underline" 
                          data-testid={`cell-address-${property.id}`}
                          onClick={() => {
                            setDetailedProperty(property);
                            setDetailsDialogOpen(true);
                          }}
                        >
                          {property.address}
                        </TableCell>
                      )}
                      {columnVisibility.tenant && (
                        <TableCell data-testid={`cell-tenant-${property.id}`}>
                          {property.tenant}
                        </TableCell>
                      )}
                      {columnVisibility.date && (
                        <TableCell data-testid={`cell-contract-date-${property.id}`}>
                          {formatDate(property.contractDate)}
                        </TableCell>
                      )}
                      {columnVisibility.rent && (
                        <TableCell className="text-right font-medium" data-testid={`cell-rent-amount-${property.id}`}>
                          {formatCurrency(property.rentAmount)}
                        </TableCell>
                      )}
                      <TableCell data-testid={`cell-payment-due-${property.id}`}>
                        {formatDate(property.paymentDueDate)}
                        {property.daysOverdue && property.daysOverdue > 0 && (
                          <span className="text-xs text-destructive ml-1">
                            (+{property.daysOverdue}д)
                          </span>
                        )}
                      </TableCell>
                      {columnVisibility.status && (
                        <TableCell data-testid={`cell-status-${property.id}`}>
                          <div className="flex items-center gap-2">
                            {getPaymentStatusBadge(actualStatus)}
                            {actualStatus === "pending" && getDaysUntilDue(property.paymentDueDate) <= 7 && getDaysUntilDue(property.paymentDueDate) > 0 && (
                              <Badge variant="secondary" className="text-xs bg-yellow-200 dark:bg-yellow-900">
                                За {getDaysUntilDue(property.paymentDueDate)} дн.
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                      )}
                      <TableCell data-testid={`cell-last-payment-${property.id}`}>
                        {property.lastPaymentDate ? formatDate(property.lastPaymentDate) : "—"}
                      </TableCell>
                      {columnVisibility.notes && (
                        <TableCell className="text-muted-foreground max-w-xs truncate" data-testid={`cell-notes-${property.id}`}>
                          {property.notes || "—"}
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {(allPropertyTags[property.id] || []).map((tag: any) => (
                            <Badge key={tag.id} style={{ backgroundColor: tag.color }} className="text-white text-xs" data-testid={`badge-tag-${tag.id}`}>
                              {tag.name}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      {customFields.map((field: CustomField) => {
                        const value = property.customFields?.[field.name];
                        const isMoneyField = field.type === "money";
                        const isDateField = field.type === "date";
                        let displayValue = "—";
                        
                        if (value) {
                          if (isMoneyField) {
                            displayValue = formatCurrency(parseFloat(value));
                          } else if (isDateField) {
                            displayValue = formatDate(value);
                          } else {
                            displayValue = value;
                          }
                        }
                        
                        return (
                          <TableCell key={field.name} data-testid={`cell-custom-${field.name}-${property.id}`} className={isMoneyField ? "text-right" : ""}>
                            {displayValue}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={async () => {
                              try {
                                const moscowToday = new Date(new Date().getTime() + 3*60*60*1000);
                                const moscowDate = moscowToday.toISOString().split('T')[0];
                                const nextMonthDate = new Date(moscowToday.getFullYear(), moscowToday.getMonth() + 1, moscowToday.getDate()).toISOString().split('T')[0];
                                
                                const response = await fetch(`/api/properties/${property.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ lastPaymentDate: moscowDate, paymentDueDate: nextMonthDate }),
                                });
                                if (response.ok) {
                                  queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
                                  queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
                                  toast({
                                    title: "Платёж записан",
                                    description: "Последний платёж - сегодня (МСК), следующий платёж через месяц",
                                  });
                                }
                              } catch (error: any) {
                                toast({
                                  title: "Ошибка",
                                  description: error.message,
                                  variant: "destructive",
                                });
                              }
                            }}
                            className="text-green-600 hover:text-green-700 hover:bg-green-100 dark:hover:bg-green-950"
                            data-testid={`button-mark-paid-${property.id}`}
                            title="Последний платёж - сегодня, дата платежа - через месяц"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleEditProperty(property)}
                            data-testid={`button-edit-${property.id}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDeleteProperty(property.id)}
                            disabled={deleteMutation.isPending}
                            data-testid={`button-delete-${property.id}`}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="text-center py-12">
              <TableIcon className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">Нет данных</h3>
              <p className="text-sm text-muted-foreground mb-4">
                В вашей таблице Google Sheets пока нет объектов
              </p>
              <p className="text-xs text-muted-foreground">
                Добавьте данные в таблицу или используйте AI для автоматического добавления
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Column Visibility Dialog */}
      <Dialog open={columnsDialogOpen} onOpenChange={setColumnsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Видимость колонок</DialogTitle>
            <DialogDescription>
              Выберите, какие колонки показывать в таблице
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-96 overflow-y-auto">
            <div className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
              <input
                type="checkbox"
                id="col-address"
                checked={columnVisibility.address}
                onChange={(e) => setColumnVisibility({ ...columnVisibility, address: e.target.checked })}
                className="w-4 h-4 cursor-pointer"
              />
              <label htmlFor="col-address" className="cursor-pointer flex-1">Адрес</label>
            </div>
            <div className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
              <input
                type="checkbox"
                id="col-tenant"
                checked={columnVisibility.tenant}
                onChange={(e) => setColumnVisibility({ ...columnVisibility, tenant: e.target.checked })}
                className="w-4 h-4 cursor-pointer"
              />
              <label htmlFor="col-tenant" className="cursor-pointer flex-1">Арендатор</label>
            </div>
            <div className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
              <input
                type="checkbox"
                id="col-rent"
                checked={columnVisibility.rent}
                onChange={(e) => setColumnVisibility({ ...columnVisibility, rent: e.target.checked })}
                className="w-4 h-4 cursor-pointer"
              />
              <label htmlFor="col-rent" className="cursor-pointer flex-1">Сумма аренды</label>
            </div>
            <div className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
              <input
                type="checkbox"
                id="col-date"
                checked={columnVisibility.date}
                onChange={(e) => setColumnVisibility({ ...columnVisibility, date: e.target.checked })}
                className="w-4 h-4 cursor-pointer"
              />
              <label htmlFor="col-date" className="cursor-pointer flex-1">Дата договора</label>
            </div>
            <div className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
              <input
                type="checkbox"
                id="col-status"
                checked={columnVisibility.status}
                onChange={(e) => setColumnVisibility({ ...columnVisibility, status: e.target.checked })}
                className="w-4 h-4 cursor-pointer"
              />
              <label htmlFor="col-status" className="cursor-pointer flex-1">Статус оплаты</label>
            </div>
            {customFields.map((field: CustomField) => (
              <div key={field.name} className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer">
                <input
                  type="checkbox"
                  id={`col-${field.name}`}
                  checked={columnVisibility[field.name] ?? true}
                  onChange={(e) => setColumnVisibility({ ...columnVisibility, [field.name]: e.target.checked })}
                  className="w-4 h-4 cursor-pointer"
                />
                <label htmlFor={`col-${field.name}`} className="cursor-pointer flex-1">{field.name}</label>
              </div>
            ))}
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setColumnsDialogOpen(false)}>
              Отмена
            </Button>
            <Button onClick={handleSaveColumnVisibility}>
              Сохранить
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={columnDialogOpen} onOpenChange={setColumnDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Добавить колонку</DialogTitle>
            <DialogDescription>
              Добавьте новую колонку в таблицу. Колонка будет автоматически создана в Google Sheets.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="column-name">Название колонки</Label>
              <Input
                id="column-name"
                placeholder="Например: Количество жильцов"
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleAddColumn();
                  }
                }}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="column-type">Тип данных</Label>
              <Select value={newColumnType} onValueChange={(value: any) => setNewColumnType(value)}>
                <SelectTrigger id="column-type">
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

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setColumnDialogOpen(false)}
                disabled={addColumnMutation.isPending}
              >
                Отмена
              </Button>
              <Button
                onClick={handleAddColumn}
                disabled={addColumnMutation.isPending}
              >
                {addColumnMutation.isPending ? "Добавление..." : "Добавить"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <PropertyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        property={selectedProperty}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить объект?</AlertDialogTitle>
            <AlertDialogDescription>
              Это действие нельзя отменить. Объект будет удален из таблицы Google Sheets.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={clearAllDialogOpen} onOpenChange={setClearAllDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Очистить всю таблицу?</AlertDialogTitle>
            <AlertDialogDescription>
              Это действие нельзя отменить. Все {properties?.length || 0} объектов будут безвозвратно удалены из таблицы Google Sheets.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => clearAllMutation.mutate()}
              disabled={clearAllMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {clearAllMutation.isPending ? "Очистка..." : "Очистить все"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PropertyDetails
        property={detailedProperty}
        open={detailsDialogOpen}
        onOpenChange={setDetailsDialogOpen}
        currency={currentCurrency}
      />
    </div>
  );
}
