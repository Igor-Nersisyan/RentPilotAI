import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Building2, DollarSign, Users, AlertCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardStats } from "@shared/schema";

interface StatsCardsProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

export function StatsCards({ stats, isLoading }: StatsCardsProps) {
  const cards = [
    {
      title: "Всего объектов",
      value: stats?.totalProperties ?? 0,
      icon: Building2,
      testId: "stat-total-properties",
    },
    {
      title: "Общий доход",
      value: `${(stats?.totalRevenue ?? 0).toLocaleString()} ₽`,
      icon: DollarSign,
      testId: "stat-total-revenue",
    },
    {
      title: "Заполняемость",
      value: `${stats?.occupancyRate ?? 0}%`,
      icon: Users,
      testId: "stat-occupancy-rate",
    },
    {
      title: "Ожидается платежей",
      value: stats?.pendingPayments ?? 0,
      icon: AlertCircle,
      testId: "stat-pending-payments",
    },
  ];

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.title} className="hover-elevate">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {card.title}
            </p>
            <card.icon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold tabular-nums" data-testid={card.testId}>
                {card.value}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
