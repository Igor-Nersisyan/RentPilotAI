import { useQuery } from "@tanstack/react-query";
import { StatsCards } from "@/components/stats-cards";
import { UpcomingEvents } from "@/components/upcoming-events";
import { DebtorsList } from "@/components/debtors-list";
import { ActionButtons } from "@/components/action-buttons";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";
import type { DashboardStats, UpcomingEvent, Debtor } from "@shared/schema";

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/dashboard-stats"],
  });

  const { data: events, isLoading: eventsLoading } = useQuery<UpcomingEvent[]>({
    queryKey: ["/api/upcoming-events"],
  });

  const { data: debtors, isLoading: debtorsLoading } = useQuery<Debtor[]>({
    queryKey: ["/api/debtors"],
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Панель управления недвижимостью
        </h1>
        <p className="text-muted-foreground mt-2">
          AI-анализ и аналитика для ваших объектов в аренде
        </p>
      </div>

      <div className="flex justify-end">
        <GoogleSheetsConnect />
      </div>

      <StatsCards stats={stats} isLoading={statsLoading} />

      <div className="grid gap-6 lg:grid-cols-2">
        <UpcomingEvents events={events} isLoading={eventsLoading} />
        <DebtorsList debtors={debtors} isLoading={debtorsLoading} />
      </div>

      <div className="flex justify-center py-8">
        <ActionButtons />
      </div>
    </div>
  );
}
