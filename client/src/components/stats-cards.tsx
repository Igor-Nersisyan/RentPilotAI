import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Building2, DollarSign, Users, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { convertCurrency } from "@/lib/currency-converter";
import type { DashboardStats } from "@shared/schema";

interface StatsCardsProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
  currency?: string;
}

export function StatsCards({ stats, isLoading, currency = "RUB" }: StatsCardsProps) {
  const convertedRevenue = convertCurrency(stats?.totalRevenue ?? 0, "RUB", currency);
  const currencySymbol = { RUB: "₽", USD: "$", EUR: "€", KZT: "₸" }[currency] || currency;

  const cards = [
    {
      title: "Всего объектов",
      value: stats?.totalProperties ?? 0,
      icon: Building2,
      testId: "stat-total-properties",
      bgColor: "bg-green-100 dark:bg-green-950",
      textColor: "text-green-600 dark:text-green-400",
    },
    {
      title: "Общий доход",
      value: `${convertedRevenue.toLocaleString()} ${currencySymbol}`,
      icon: DollarSign,
      testId: "stat-total-revenue",
      bgColor: "bg-emerald-100 dark:bg-emerald-950",
      textColor: "text-emerald-600 dark:text-emerald-400",
    },
    {
      title: "Оплачено",
      value: stats?.paidCount ?? 0,
      icon: CheckCircle2,
      testId: "stat-paid-count",
      bgColor: "bg-green-100 dark:bg-green-950",
      textColor: "text-green-600 dark:text-green-400",
    },
    {
      title: "Ожидание платежа",
      value: stats?.pendingCount ?? 0,
      icon: Clock,
      testId: "stat-pending-count",
      bgColor: "bg-amber-100 dark:bg-amber-950",
      textColor: "text-amber-600 dark:text-amber-400",
    },
    {
      title: "Просрочено",
      value: stats?.overdueCount ?? 0,
      icon: AlertCircle,
      testId: "stat-overdue-count",
      bgColor: "bg-red-100 dark:bg-red-950",
      textColor: "text-red-600 dark:text-red-400",
    },
    {
      title: "Заполняемость",
      value: `${stats?.occupancyRate ?? 0}%`,
      icon: Users,
      testId: "stat-occupancy-rate",
      bgColor: "bg-purple-100 dark:bg-purple-950",
      textColor: "text-purple-600 dark:text-purple-400",
    },
  ];

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {cards.map((card, idx) => (
        <Card 
          key={card.title} 
          className="hover-elevate transition-all-smooth"
        >
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {card.title}
            </p>
            <div className={`${card.bgColor} p-2 rounded-lg`}>
              <card.icon className={`h-5 w-5 ${card.textColor}`} />
            </div>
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
