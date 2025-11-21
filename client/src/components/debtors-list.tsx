import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertCircle, TrendingDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { convertCurrency } from "@/lib/currency-converter";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { Debtor } from "@shared/schema";

interface DebtorsListProps {
  debtors: Debtor[] | undefined;
  isLoading: boolean;
  currency?: string;
}

export function DebtorsList({ debtors, isLoading, currency = "RUB" }: DebtorsListProps) {
  const currencySymbol = { RUB: "₽", USD: "$", EUR: "€", KZT: "₸" }[currency] || currency;
  const { toast } = useToast();

  const totalOwed = debtors?.reduce((sum, d) => sum + d.amountOwed, 0) ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-semibold flex items-center gap-2">
          <TrendingDown className="h-5 w-5 text-destructive" />
          Должники {debtors && debtors.length > 0 ? `(${debtors.length})` : ""}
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
              <div className="mb-4 p-3 bg-red-50 dark:bg-red-950 rounded-lg border border-red-200 dark:border-red-800">
                <p className="text-sm text-muted-foreground">Всего задолженности</p>
                <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                  {convertCurrency(totalOwed, "RUB", currency).toLocaleString()} {currencySymbol}
                </p>
              </div>
              {debtors.map((debtor, idx) => (
                <div
                  key={debtor.id}
                  className={`flex items-start justify-between gap-4 rounded-md border border-red-200 dark:border-red-800 p-3 hover-elevate transition-all-smooth bg-red-50 dark:bg-red-950/30`}
                  data-testid={`debtor-${debtor.id}`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {debtor.tenant}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {debtor.propertyAddress}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold tabular-nums text-red-600 dark:text-red-400">
                        {convertCurrency(debtor.amountOwed, "RUB", currency).toLocaleString()} {currencySymbol}
                      </span>
                      <Badge variant="destructive" className="text-xs">
                        {debtor.daysOverdue} дн.
                      </Badge>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      toast({
                        title: "Отправка напоминания",
                        description: `Напоминание отправлено ${debtor.tenant}`,
                      });
                    }}
                    className="text-xs whitespace-nowrap"
                    data-testid={`button-remind-${debtor.id}`}
                  >
                    Напомнить
                  </Button>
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
