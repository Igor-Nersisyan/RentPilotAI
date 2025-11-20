import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { RefreshCw, Table as TableIcon, Info, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { CustomFieldsManager } from "@/components/custom-fields-manager";
import { useToast } from "@/hooks/use-toast";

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
}

export default function PropertiesPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [propertyToDelete, setPropertyToDelete] = useState<string | null>(null);
  const { toast } = useToast();

  const { data: properties, isLoading, error, refetch } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
    refetchInterval: 30000, // Auto-refresh every 30 seconds
  });

  const deleteMutation = useMutation({
    mutationFn: async (propertyId: string) => {
      const response = await fetch(`/api/properties/${propertyId}?userId=demo-user`, {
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

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
    refetch();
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
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return new Intl.DateTimeFormat("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(date);
    } catch {
      return dateString;
    }
  };

  if (error) {
    const errorMessage = (error as any)?.message || "Не удалось загрузить данные";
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
            <p className="text-sm text-muted-foreground mb-4">
              Пожалуйста, убедитесь что вы:
            </p>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-2 mb-4">
              <li>Подключили Google Sheets через настройки</li>
              <li>Выбрали таблицу для работы</li>
              <li>Настроили соответствие полей</li>
            </ul>
            <Button onClick={handleRefresh} data-testid="button-retry">
              Попробовать снова
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-properties">Объекты недвижимости</h1>
          <p className="text-muted-foreground">
            Живая таблица с данными из Google Sheets
            {properties && ` • ${properties.length} объектов`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={handleAddProperty}
            variant="default"
            data-testid="button-add-property"
          >
            <Plus className="h-4 w-4 mr-2" />
            Добавить объект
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
                    <TableHead>Адрес</TableHead>
                    <TableHead>Арендатор</TableHead>
                    <TableHead>Дата договора</TableHead>
                    <TableHead className="text-right">Сумма аренды</TableHead>
                    <TableHead>Дата платежа</TableHead>
                    <TableHead>Статус</TableHead>
                    <TableHead>Последний платеж</TableHead>
                    <TableHead>Примечания</TableHead>
                    <TableHead className="text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {properties.map((property) => (
                    <TableRow key={property.id} data-testid={`row-property-${property.id}`}>
                      <TableCell className="font-medium" data-testid={`cell-address-${property.id}`}>
                        {property.address}
                      </TableCell>
                      <TableCell data-testid={`cell-tenant-${property.id}`}>
                        {property.tenant}
                      </TableCell>
                      <TableCell data-testid={`cell-contract-date-${property.id}`}>
                        {formatDate(property.contractDate)}
                      </TableCell>
                      <TableCell className="text-right font-medium" data-testid={`cell-rent-amount-${property.id}`}>
                        {formatCurrency(property.rentAmount)}
                      </TableCell>
                      <TableCell data-testid={`cell-payment-due-${property.id}`}>
                        {formatDate(property.paymentDueDate)}
                        {property.daysOverdue && property.daysOverdue > 0 && (
                          <span className="text-xs text-destructive ml-1">
                            (+{property.daysOverdue}д)
                          </span>
                        )}
                      </TableCell>
                      <TableCell data-testid={`cell-status-${property.id}`}>
                        {getPaymentStatusBadge(property.paymentStatus)}
                      </TableCell>
                      <TableCell data-testid={`cell-last-payment-${property.id}`}>
                        {property.lastPaymentDate ? formatDate(property.lastPaymentDate) : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-xs truncate" data-testid={`cell-notes-${property.id}`}>
                        {property.notes || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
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
                  ))}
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

      <CustomFieldsManager />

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
    </div>
  );
}
