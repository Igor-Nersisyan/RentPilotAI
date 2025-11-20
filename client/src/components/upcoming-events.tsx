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
        return "border-chart-1";
      case "contract_renewal":
        return "border-chart-3";
      case "inspection":
        return "border-chart-2";
      default:
        return "border-border";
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
            <div className="space-y-4" data-testid="upcoming-events-list">
              {events.map((event) => {
                const Icon = getEventIcon(event.eventType);
                const colorClass = getEventColor(event.eventType);
                
                return (
                  <div
                    key={event.id}
                    className={`flex gap-4 rounded-md border-l-4 ${colorClass} pl-4 py-2`}
                    data-testid={`event-${event.id}`}
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {event.propertyAddress}
                      </p>
                      <p className="text-sm text-muted-foreground">{event.description}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {format(parseISO(event.date), "MMM d, yyyy")}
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
