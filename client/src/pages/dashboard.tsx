import { useQuery, useQueryClient } from "@tanstack/react-query";
import { StatsCards } from "@/components/stats-cards";
import { UpcomingEvents } from "@/components/upcoming-events";
import { DebtorsList } from "@/components/debtors-list";
import { ActionButtons } from "@/components/action-buttons";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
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

  return (
    <div className="space-y-8 animate-fade-in-up">
      <div className="animate-fade-in-up" style={{ animationDelay: "0ms" }}>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Панель управления недвижимостью
        </h1>
        <p className="text-muted-foreground mt-2">
          AI-анализ и аналитика для ваших объектов в аренде
        </p>
      </div>

      <div className="flex justify-end gap-2 animate-fade-in-up" style={{ animationDelay: "50ms" }}>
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

      <div className="animate-fade-in-up" style={{ animationDelay: "100ms" }}>
        <StatsCards stats={stats} isLoading={statsLoading} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 animate-fade-in-up" style={{ animationDelay: "200ms" }}>
        <UpcomingEvents events={events} isLoading={eventsLoading} />
        <DebtorsList debtors={debtors} isLoading={debtorsLoading} />
      </div>

      <div className="flex justify-center py-8 animate-fade-in-up" style={{ animationDelay: "300ms" }}>
        <ActionButtons />
      </div>
    </div>
  );
}
