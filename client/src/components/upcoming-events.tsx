import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar, FileText, Wrench } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { UpcomingEvent } from "@shared/schema";
import { format, parseISO } from "date-fns";

interface UpcomingEventsProps {
  events: UpcomingEvent[] | undefined;
  isLoading: boolean;
}

export function UpcomingEvents({ events, isLoading }: UpcomingEventsProps) {
  const getEventIcon = (type: UpcomingEvent["eventType"]) => {
    switch (type) {
      case "payment_due":
        return Calendar;
      case "contract_renewal":
        return FileText;
      case "inspection":
        return Wrench;
      default:
        return Calendar;
    }
  };

  const getEventColor = (type: UpcomingEvent["eventType"]) => {
    switch (type) {
      case "payment_due":
        return {
          border: "border-l-blue-500",
          bg: "bg-blue-50 dark:bg-blue-950/30",
          icon: "bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400"
        };
      case "contract_renewal":
        return {
          border: "border-l-amber-500",
          bg: "bg-amber-50 dark:bg-amber-950/30",
          icon: "bg-amber-100 dark:bg-amber-900 text-amber-600 dark:text-amber-400"
        };
      case "inspection":
        return {
          border: "border-l-emerald-500",
          bg: "bg-emerald-50 dark:bg-emerald-950/30",
          icon: "bg-emerald-100 dark:bg-emerald-900 text-emerald-600 dark:text-emerald-400"
        };
      default:
        return {
          border: "border-l-muted",
          bg: "bg-muted/20",
          icon: "bg-muted"
        };
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-semibold">Предстоящие события</CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px] pr-4">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-4">
                  <Skeleton className="h-12 w-12 rounded-md" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : events && events.length > 0 ? (
            <div className="space-y-3" data-testid="upcoming-events-list">
              {events.map((event, idx) => {
                const Icon = getEventIcon(event.eventType);
                const colors = getEventColor(event.eventType);
                
                return (
                  <div
                    key={event.id}
                    className={`flex gap-4 rounded-lg border-l-4 ${colors.border} ${colors.bg} px-4 py-3 transition-all-smooth hover-elevate animate-slide-in-left`}
                    style={{ animationDelay: `${idx * 50}ms` }}
                    data-testid={`event-${event.id}`}
                  >
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${colors.icon}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {event.propertyAddress}
                      </p>
                      <p className="text-sm text-muted-foreground truncate">{event.description}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {format(parseISO(event.date), "d MMM yyyy")}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Calendar className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-sm text-muted-foreground">Нет предстоящих событий</p>
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
