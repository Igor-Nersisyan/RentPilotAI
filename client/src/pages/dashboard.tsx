import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { StatsCards } from "@/components/stats-cards";
import { UpcomingEvents } from "@/components/upcoming-events";
import { DebtorsList } from "@/components/debtors-list";
import { PaymentAnalytics } from "@/components/payment-analytics";
import { ActionButtons } from "@/components/action-buttons";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { Button } from "@/components/ui/button";
import { RefreshCw, AlertCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { DashboardStats, UpcomingEvent, Debtor } from "@shared/schema";

export default function Dashboard() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/dashboard-stats"],
  });

  const { data: events, isLoading: eventsLoading } = useQuery<UpcomingEvent[]>({
    queryKey: ["/api/upcoming-events"],
  });

  const { data: debtors, isLoading: debtorsLoading } = useQuery<Debtor[]>({
    queryKey: ["/api/debtors"],
  });

  const { data: appSettings } = useQuery({
    queryKey: ["/api/app-settings"],
  });

  const currentCurrency = (appSettings as any)?.currency || "RUB";

  const handleRefresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] }),
    ]);
    
    toast({
      title: "✓ Обновлено",
      description: "Данные успешно обновлены",
    });
  };

  const overdueCount = stats?.overdueCount ?? 0;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Панель управления недвижимостью
          </h1>
          <p className="text-muted-foreground mt-2">
            AI-анализ и аналитика для ваших объектов в аренде
          </p>
        </div>
        {overdueCount > 0 && (
          <Badge variant="destructive" className="text-base px-3 py-1 h-fit">
            <AlertCircle className="h-4 w-4 mr-2" />
            {overdueCount} просрочен{overdueCount === 1 ? "о" : "ных"}
          </Badge>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={handleRefresh}
          data-testid="button-refresh-dashboard"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Обновить
        </Button>
        <GoogleSheetsConnect />
      </div>

      <StatsCards stats={stats} isLoading={statsLoading} currency={currentCurrency} />

      <div className="grid gap-6 lg:grid-cols-3">
        <PaymentAnalytics stats={stats} isLoading={statsLoading} />
        <UpcomingEvents events={events} isLoading={eventsLoading} />
        <DebtorsList debtors={debtors} isLoading={debtorsLoading} currency={currentCurrency} />
      </div>

      <div className="flex justify-center py-8">
        <ActionButtons />
      </div>
    </div>
  );
}
