import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
} from "recharts";
import { TrendingUp, DollarSign, AlertTriangle, CheckCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { convertCurrency } from "@/lib/currency-converter";

interface Property {
  id: string;
  address: string;
  tenant: string;
  rentAmount: number;
  paymentStatus: "paid" | "pending" | "overdue";
  daysOverdue?: number;
}

interface DashboardStats {
  totalProperties: number;
  totalRevenue: number;
  occupancyRate?: number;
  pendingPayments?: number;
  paidCount?: number;
  pendingCount?: number;
  overdueCount?: number;
}

export default function AnalyticsPage() {
  const { data: properties, isLoading: propertiesLoading } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/dashboard-stats"],
  });

  const { data: appSettings } = useQuery({
    queryKey: ["/api/app-settings"],
  });

  const isLoading = propertiesLoading || statsLoading;
  const currentCurrency = (appSettings as any)?.currency || "RUB";

  // Prepare chart data
  const allStatusData = [
    { name: "Оплачено", value: stats?.paidCount || 0, color: "hsl(var(--primary))" },
    { name: "Ожидается", value: stats?.pendingCount || 0, color: "hsl(var(--muted))" },
    { name: "Просрочено", value: stats?.overdueCount || 0, color: "hsl(var(--destructive))" },
  ];
  
  // Filter out zero values for better pie chart display
  const statusData = allStatusData.filter(item => item.value > 0);

  const revenueByProperty = properties
    ?.map((property) => ({
      name: property.address.length > 35 ? property.address.substring(0, 32) + "..." : property.address, // Truncate long addresses
      fullAddress: property.address, // Keep full address for tooltip
      amount: property.rentAmount,
      status: property.paymentStatus,
    }))
    .slice(0, 10) || []; // Top 10 properties

  const formatCurrency = (value: number) => {
    const converted = convertCurrency(value, "RUB", currentCurrency);
    const currencyCode = currentCurrency;
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 0,
    }).format(converted);
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Аналитика</h1>
          <p className="text-muted-foreground">Статистика и графики по объектам</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-32" data-testid={`skeleton-stat-${i}`} />
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[...Array(2)].map((_, i) => (
            <Skeleton key={i} className="h-80" data-testid={`skeleton-chart-${i}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-analytics">Аналитика</h1>
        <p className="text-muted-foreground">Статистика и графики по объектам недвижимости</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card data-testid="card-total-revenue" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Общий доход</CardTitle>
            <div className="bg-emerald-100 dark:bg-emerald-950 p-2 rounded-lg">
              <DollarSign className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-revenue">
              {formatCurrency(stats?.totalRevenue || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Ежемесячная арендная плата
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-paid-count" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Оплачено</CardTitle>
            <div className="bg-green-100 dark:bg-green-950 p-2 rounded-lg">
              <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-paid-count">
              {stats?.paidCount || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Объектов с оплаченной арендой
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-pending-count" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ожидается</CardTitle>
            <div className="bg-green-100 dark:bg-green-950 p-2 rounded-lg">
              <TrendingUp className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-pending-count">
              {stats?.pendingCount || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Платежей ожидается
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-overdue-count" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Просрочено</CardTitle>
            <div className="bg-red-100 dark:bg-red-950 p-2 rounded-lg">
              <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive" data-testid="text-overdue-count">
              {stats?.overdueCount || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Платежей просрочено
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-overdue-percent" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Процент просрочек</CardTitle>
            <div className="bg-orange-100 dark:bg-orange-950 p-2 rounded-lg">
              <AlertTriangle className="h-5 w-5 text-orange-600 dark:text-orange-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-overdue-percent">
              {stats?.totalProperties ? ((stats.overdueCount || 0) / stats.totalProperties * 100).toFixed(1) : 0}%
            </div>
            <p className="text-xs text-muted-foreground">
              От всех объектов
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-avg-overdue-days" className="hover-elevate transition-all-smooth">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Средний срок просрочки</CardTitle>
            <div className="bg-red-100 dark:bg-red-950 p-2 rounded-lg">
              <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-avg-overdue-days">
              {properties && properties.filter(p => p.paymentStatus === "overdue").length > 0 
                ? (properties.filter(p => p.paymentStatus === "overdue").reduce((sum, p) => sum + (p.daysOverdue || 0), 0) / properties.filter(p => p.paymentStatus === "overdue").length).toFixed(0)
                : 0} дн.
            </div>
            <p className="text-xs text-muted-foreground">
              Для просроченных платежей
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card data-testid="card-status-chart" className="hover-elevate transition-all-smooth">
          <CardHeader>
            <CardTitle>Распределение статусов</CardTitle>
            <CardDescription>
              Статистика платежей по всем объектам
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  labelLine={true}
                  label={({ name, value }) => `${name}: ${value}`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number) => value} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card data-testid="card-revenue-chart" className="hover-elevate transition-all-smooth">
          <CardHeader>
            <CardTitle>Доход по объектам</CardTitle>
            <CardDescription>
              Топ-10 объектов по сумме аренды
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              <BarChart data={revenueByProperty} margin={{ top: 20, right: 30, left: 0, bottom: 120 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="name"
                  angle={-45}
                  textAnchor="end"
                  height={120}
                  tick={{ fontSize: 11 }}
                  interval={0}
                />
                <YAxis tickFormatter={(value) => `${value / 1000}k`} />
                <Tooltip
                  formatter={(value: number) => formatCurrency(value)}
                  labelFormatter={(label) => {
                    const item = revenueByProperty.find(p => p.name === label);
                    return item?.fullAddress || label;
                  }}
                  labelStyle={{ color: "hsl(var(--foreground))" }}
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                  }}
                />
                <Bar dataKey="amount" fill="hsl(var(--primary))" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {properties && properties.length > 0 && (
        <Card data-testid="card-top-debtors" className="hover-elevate transition-all-smooth">
          <CardHeader>
            <CardTitle>Должники</CardTitle>
            <CardDescription>
              Объекты с просроченными платежами
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {properties
                .filter((p) => p.paymentStatus === "overdue")
                .sort((a, b) => (b.daysOverdue || 0) - (a.daysOverdue || 0))
                .slice(0, 5)
                .map((property, idx) => (
                  <div
                    key={property.id}
                    className={`flex items-center justify-between p-3 rounded-lg border transition-all-smooth hover-elevate ${
                      idx % 2 === 0 ? "bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900" : "border-card-border"
                    }`}
                    data-testid={`debtor-item-${property.id}`}
                  >
                    <div className="space-y-1">
                      <p className="font-medium" data-testid={`debtor-address-${property.id}`}>
                        {property.address}
                      </p>
                      <p className="text-sm text-muted-foreground" data-testid={`debtor-tenant-${property.id}`}>
                        {property.tenant}
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <p className="font-medium text-destructive" data-testid={`debtor-amount-${property.id}`}>
                        {formatCurrency(property.rentAmount)}
                      </p>
                      <p className="text-xs text-muted-foreground" data-testid={`debtor-days-${property.id}`}>
                        Просрочка: {property.daysOverdue} дн.
                      </p>
                    </div>
                  </div>
                ))}
              {properties.filter((p) => p.paymentStatus === "overdue").length === 0 && (
                <p className="text-center text-muted-foreground py-6">
                  Нет просроченных платежей
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
