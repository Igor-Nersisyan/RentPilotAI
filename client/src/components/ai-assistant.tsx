import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Mic, Send, Upload, Loader } from "lucide-react";

export function AIAssistant() {
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processMutation = useMutation({
    mutationFn: async (command: string) => {
      const response = await fetch("/api/ai-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });

      if (!response.ok) {
        throw new Error("Ошибка обработки команды");
      }

      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: "✓ Команда выполнена",
        description: data.message || "Действие выполнено успешно",
      });
      setInput("");
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleSendCommand = async () => {
    if (!input.trim()) return;
    processMutation.mutate(input);
  };

  const handleVoiceInput = async () => {
    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      setIsListening(true);
      const recognition = new (window as any).webkitSpeechRecognition();
      recognition.lang = "ru-RU";

      recognition.onresult = (event: any) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(transcript);
        setIsListening(false);
      };

      recognition.onerror = () => {
        toast({
          title: "Ошибка",
          description: "Не удалось распознать речь",
          variant: "destructive",
        });
        setIsListening(false);
      };

      recognition.start();
    } catch (error) {
      toast({
        title: "Ошибка",
        description: "Голосовой ввод не поддерживается",
        variant: "destructive",
      });
      setIsListening(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/ai-process-file", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Ошибка обработки файла");
      const data = await response.json();

      toast({
        title: "✓ Файл обработан",
        description: data.message,
      });
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error.message,
        variant: "destructive",
      });
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <Card className="p-6 bg-gradient-to-br from-green-50 dark:from-green-950/20 to-transparent border-green-200 dark:border-green-800">
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">Умный помощник</h3>
          <p className="text-sm text-muted-foreground">Отправьте команду текстом или голосом</p>
        </div>

        <Textarea
          placeholder="Например: Добавь новый объект на ул. Пушкина, 10 с арендатором Иванов И.П., сумма 50000 руб."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.ctrlKey) {
              handleSendCommand();
            }
          }}
          data-testid="input-ai-command"
          className="resize-none"
          rows={3}
        />

        <div className="flex gap-2 flex-wrap">
          <Button
            onClick={handleSendCommand}
            disabled={processMutation.isPending || !input.trim()}
            data-testid="button-send-command"
            className="flex-1 sm:flex-none"
          >
            {processMutation.isPending ? (
              <>
                <Loader className="w-4 h-4 mr-2 animate-spin" />
                Обработка...
              </>
            ) : (
              <>
                <Send className="w-4 h-4 mr-2" />
                Отправить
              </>
            )}
          </Button>

          <Button
            onClick={handleVoiceInput}
            variant={isListening ? "destructive" : "outline"}
            disabled={processMutation.isPending}
            data-testid="button-voice-input"
            className="flex-1 sm:flex-none"
          >
            <Mic className="w-4 h-4 mr-2" />
            {isListening ? "Слушаю..." : "Голос"}
          </Button>

          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="outline"
            disabled={processMutation.isPending}
            data-testid="button-upload-file"
            className="flex-1 sm:flex-none"
          >
            <Upload className="w-4 h-4 mr-2" />
            Файл
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf"
            onChange={handleFileUpload}
            className="hidden"
            data-testid="input-file-upload"
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Совет: Используйте Ctrl+Enter для быстрой отправки команды
        </p>
      </div>
    </Card>
  );
}
