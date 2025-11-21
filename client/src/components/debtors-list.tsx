import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { convertCurrency } from "@/lib/currency-converter";
import type { Debtor } from "@shared/schema";

interface DebtorsListProps {
  debtors: Debtor[] | undefined;
  isLoading: boolean;
  currency?: string;
}

export function DebtorsList({ debtors, isLoading, currency = "RUB" }: DebtorsListProps) {
  const currencySymbol = { RUB: "₽", USD: "$", EUR: "€", KZT: "₸" }[currency] || currency;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-semibold flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-destructive" />
          Оповещение о должниках
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px] pr-4">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
          ) : debtors && debtors.length > 0 ? (
            <div className="space-y-3" data-testid="debtors-list">
              {debtors.map((debtor, idx) => (
                <div
                  key={debtor.id}
                  className={`flex items-start justify-between gap-4 rounded-md border border-card-border p-4 hover-elevate transition-all-smooth ${
                    idx % 2 === 0 ? "bg-muted/30" : "bg-transparent"
                  }`}
                  data-testid={`debtor-${debtor.id}`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {debtor.tenant}
                    </p>
                    <p className="text-sm text-muted-foreground truncate">
                      {debtor.propertyAddress}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-lg font-bold tabular-nums text-destructive">
                        {convertCurrency(debtor.amountOwed, "RUB", currency).toLocaleString()} {currencySymbol}
                      </span>
                      <Badge variant="destructive" className="text-xs">
                        {debtor.daysOverdue} дн. просрочки
                      </Badge>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-sm text-muted-foreground">Нет задолженностей</p>
              <p className="text-xs text-muted-foreground mt-1">Все платежи актуальны</p>
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
