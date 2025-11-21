import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardStats } from "@shared/schema";

interface PaymentAnalyticsProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

export function PaymentAnalytics({ stats, isLoading }: PaymentAnalyticsProps) {
  const data = [
    { name: "Оплачено", value: stats?.paidCount ?? 0, fill: "#10b981" },
    { name: "Ожидание", value: stats?.pendingCount ?? 0, fill: "#f59e0b" },
    { name: "Просрочено", value: stats?.overdueCount ?? 0, fill: "#ef4444" },
  ].filter(d => d.value > 0);

  const total = (stats?.paidCount ?? 0) + (stats?.pendingCount ?? 0) + (stats?.overdueCount ?? 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Статистика платежей</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full" />
          </div>
        ) : data.length > 0 ? (
          <div className="space-y-4">
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={data}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, value }) => `${name}: ${value}`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {data.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => `${value} объектов`} />
              </PieChart>
            </ResponsiveContainer>
            <div className="grid grid-cols-3 gap-2 pt-4">
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Оплачено</p>
                <p className="text-2xl font-bold text-green-600">{stats?.paidCount ?? 0}</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Ожидание</p>
                <p className="text-2xl font-bold text-amber-600">{stats?.pendingCount ?? 0}</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Просрочено</p>
                <p className="text-2xl font-bold text-red-600">{stats?.overdueCount ?? 0}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-muted-foreground">Нет данных</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
