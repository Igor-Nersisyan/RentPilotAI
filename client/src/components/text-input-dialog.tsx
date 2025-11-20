import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Loader2, Send, RefreshCcw } from "lucide-react";
import type { AIProcessingResult } from "@shared/schema";

interface TextInputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TextInputDialog({ open, onOpenChange }: TextInputDialogProps) {
  const [message, setMessage] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (text: string) => {
      // This is a placeholder for the actual API call.
      // In a real application, you would make a network request here.
      const res = await apiRequest("POST", "/api/process-text", { message: text });
      return await res.json();
    },
    onSuccess: (data: AIProcessingResult) => {
      if (data.success) {
        toast({
          title: "Успешно",
          description: data.message,
        });
        // Invalidate queries to refetch data after successful mutation
        queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
        // Also invalidate user settings if they are relevant to the AI response
        queryClient.invalidateQueries({ queryKey: ["/api/user-settings/demo-user"] });
        setMessage("");
        onOpenChange(false);
      } else {
        toast({
          variant: "destructive",
          title: "Ошибка",
          description: data.error || "Не удалось обработать текст",
        });
      }
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: error.message || "Не удалось обработать текст",
      });
    },
  });

  const handleSubmit = () => {
    if (!message.trim()) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Пожалуйста, введите сообщение",
      });
      return;
    }
    mutation.mutate(message);
  };

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
    queryClient.invalidateQueries({ queryKey: ["/api/user-settings/demo-user"] });
    toast({
      title: "Обновлено",
      description: "Данные были обновлены.",
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Обработка текста с помощью AI</DialogTitle>
          <DialogDescription>
            Опишите обновления объектов, задайте вопросы или запросите отчеты на естественном языке.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <Textarea
            placeholder="Например: Добавить новый объект по адресу Москва, ул. Ленина 15, арендатор Иванов, аренда 50000..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="min-h-[150px]"
            data-testid="input-text-message"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
              data-testid="button-cancel-text"
            >
              Отмена
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={mutation.isPending}
              className="gap-2"
              data-testid="button-submit-text"
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Обработка...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Отправить
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
      {/* Button to refresh data on the main dashboard */}
      <div className="fixed bottom-4 right-4 z-50">
        <Button onClick={handleRefresh} variant="outline" className="gap-2">
          <RefreshCcw className="h-4 w-4" />
          Обновить
        </Button>
      </div>
    </Dialog>
  );
}