import { useState, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Loader2, Mic, Square } from "lucide-react";
import type { AIProcessingResult } from "@shared/schema";

interface VoiceInputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function VoiceInputDialog({ open, onOpenChange }: VoiceInputDialogProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (audio: Blob) => {
      const formData = new FormData();
      formData.append("audio", audio, "recording.webm");

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 150000); // 2.5 минуты таймаут

      try {
        const response = await fetch("/api/process-voice", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || "Не удалось обработать голосовой ввод");
        }

        return await response.json() as AIProcessingResult;
      } catch (error: any) {
        clearTimeout(timeoutId);
        if (error.name === 'AbortError') {
          throw new Error("Превышено время ожидания. Попробуйте ещё раз с более коротким сообщением.");
        }
        throw error;
      }
    },
    onSuccess: (data) => {
      if (data.success) {
        toast({
          title: "Успешно",
          description: data.message,
        });
        queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
        queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
        setAudioBlob(null);
        onOpenChange(false);
      } else {
        toast({
          variant: "destructive",
          title: "Ошибка",
          description: data.error || "Не удалось обработать голосовой ввод",
        });
      }
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: error.message || "Не удалось обработать голосовой ввод",
      });
    },
  });

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      const chunks: BlobPart[] = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks, { type: "audio/webm" });
        setAudioBlob(blob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Не удалось получить доступ к микрофону",
      });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const handleSubmit = () => {
    if (audioBlob) {
      mutation.mutate(audioBlob);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Голосовой ввод с AI</DialogTitle>
          <DialogDescription>
            Запишите голосовое сообщение для добавления или обновления информации об объектах.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6 py-6">
          <div className="flex flex-col items-center justify-center gap-6">
            <div className={`flex h-32 w-32 items-center justify-center rounded-full ${isRecording ? "bg-destructive animate-pulse" : "bg-muted"}`}>
              <Mic className={`h-16 w-16 ${isRecording ? "text-destructive-foreground" : "text-muted-foreground"}`} />
            </div>

            {!audioBlob ? (
              <Button
                size="lg"
                variant={isRecording ? "destructive" : "default"}
                onClick={isRecording ? stopRecording : startRecording}
                className="gap-2 w-full"
                data-testid={isRecording ? "button-stop-recording" : "button-start-recording"}
              >
                {isRecording ? (
                  <>
                    <Square className="h-5 w-5" />
                    Остановить запись
                  </>
                ) : (
                  <>
                    <Mic className="h-5 w-5" />
                    Начать запись
                  </>
                )}
              </Button>
            ) : (
              <div className="w-full space-y-2">
                <p className="text-sm text-center text-muted-foreground">Запись готова к отправке</p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setAudioBlob(null)}
                    className="flex-1"
                    data-testid="button-re-record"
                  >
                    Перезаписать
                  </Button>
                  <Button
                    onClick={handleSubmit}
                    disabled={mutation.isPending}
                    className="flex-1 gap-2"
                    data-testid="button-submit-voice"
                  >
                    {mutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Обработка...
                      </>
                    ) : (
                      "Отправить"
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}