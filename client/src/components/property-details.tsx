import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar, Home, Users, DollarSign, FileText, Check, Clock, AlertCircle } from "lucide-react";
import { convertCurrency } from "@/lib/currency-converter";
import type { Property } from "@shared/schema";

const formatDate = (dateString: string) => {
  if (!dateString) return "—";
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString("ru-RU", { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return dateString;
  }
};

interface PropertyDetailsProps {
  property: Property | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currency?: string;
}

export function PropertyDetails({ property, open, onOpenChange, currency = "RUB" }: PropertyDetailsProps) {
  if (!property) return null;

  const currencySymbol = { RUB: "₽", USD: "$", EUR: "€", KZT: "₸" }[currency] || currency;
  const rentConverted = convertCurrency(property.rentAmount, "RUB", currency);

  const statusConfig = {
    paid: { label: "Оплачено", icon: Check, color: "bg-green-100 dark:bg-green-950" },
    pending: { label: "Ожидание платежа", icon: Clock, color: "bg-amber-100 dark:bg-amber-950" },
    overdue: { label: "Просрочено", icon: AlertCircle, color: "bg-red-100 dark:bg-red-950" },
  };

  const status = statusConfig[property.paymentStatus];
  const StatusIcon = status.icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">{property.address}</DialogTitle>
          <DialogDescription>Полная информация об объекте</DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Payment Status */}
          <div className={`${status.color} p-4 rounded-lg`}>
            <div className="flex items-center gap-2 mb-2">
              <StatusIcon className="h-5 w-5" />
              <span className="font-semibold">Статус платежа</span>
            </div>
            <Badge variant={property.paymentStatus === "paid" ? "default" : property.paymentStatus === "overdue" ? "destructive" : "secondary"}>
              {status.label}
            </Badge>
          </div>

          {/* Tenant Info */}
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Users className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Арендатор</p>
                    <p className="text-lg font-semibold">{property.tenant}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Home className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Адрес</p>
                    <p className="text-lg font-semibold">{property.address}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Financial Info */}
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <DollarSign className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Размер аренды</p>
                    <p className="text-2xl font-bold">{rentConverted.toLocaleString()} {currencySymbol}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Dates */}
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Calendar className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-muted-foreground">Дата договора</p>
                    <p className="text-lg font-semibold">{formatDate(property.contractDate)}</p>
                  </div>
                </div>
                <div className="border-t pt-4">
                  <p className="text-sm font-medium text-muted-foreground">Дата оплаты</p>
                  <p className="text-lg font-semibold">{property.paymentDueDate ? formatDate(property.paymentDueDate) : "—"}</p>
                </div>
                {property.lastPaymentDate && (
                  <div className="border-t pt-4">
                    <p className="text-sm font-medium text-muted-foreground">Последняя оплата</p>
                    <p className="text-lg font-semibold">{formatDate(property.lastPaymentDate)}</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Notes */}
          {property.notes && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-start gap-3">
                  <FileText className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Примечания</p>
                    <p className="text-base mt-2 whitespace-pre-wrap">{property.notes}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Custom Fields */}
          {property.customFields && Object.keys(property.customFields).length > 0 && (
            <Card>
              <CardContent className="pt-6">
                <h4 className="font-semibold mb-4">Дополнительные данные</h4>
                <div className="space-y-3">
                  {Object.entries(property.customFields).map(([key, value]) => (
                    <div key={key} className="border-b pb-2 last:border-b-0">
                      <p className="text-sm font-medium text-muted-foreground">{key}</p>
                      <p className="text-base">{value || "—"}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
