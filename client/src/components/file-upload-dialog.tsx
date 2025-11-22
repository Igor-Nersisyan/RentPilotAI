import { useState, useCallback } from "react";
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
import { Upload, Loader2, FileText, X, FileSpreadsheet, File } from "lucide-react";
import type { DocumentProcessingResult } from "@shared/schema";
import * as XLSX from "xlsx";

interface FileUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FileUploadDialog({ open, onOpenChange }: FileUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<"image" | "text" | "table" | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (uploadFile: File) => {
      const formData = new FormData();
      formData.append("file", uploadFile);
      
      const response = await fetch("/api/process-document", {
        method: "POST",
        body: formData,
      });
      
      const data = await response.json() as DocumentProcessingResult;
      
      if (!response.ok) {
        const errorMessage = data.error || "Не удалось обработать документ";
        
        if (errorMessage.includes("Quota exceeded") || errorMessage.includes("quota")) {
          throw new Error("Превышен лимит запросов к Google Sheets. Пожалуйста, подождите минуту и попробуйте снова.");
        }
        
        throw new Error(errorMessage);
      }
      
      return data;
    },
    onSuccess: async (data) => {
      if (data.success) {
        const hasErrors = data.error && data.error.length > 0;
        toast({
          title: hasErrors ? "Частично успешно" : "Успешно",
          description: hasErrors ? `${data.message}\n\nНекоторые строки не были импортированы:\n${data.error}` : data.message,
          variant: hasErrors ? "default" : "default",
        });
        
        // Wait for all cache invalidations to complete before closing dialog
        await Promise.all([
          queryClient.refetchQueries({ queryKey: ["/api/properties"] }),
          queryClient.refetchQueries({ queryKey: ["/api/dashboard-stats"] }),
          queryClient.refetchQueries({ queryKey: ["/api/upcoming-events"] }),
          queryClient.refetchQueries({ queryKey: ["/api/debtors"] }),
          queryClient.refetchQueries({ queryKey: ["/api/user-settings"] }),
        ]);
        
        setFile(null);
        setPreview(null);
        onOpenChange(false);
      } else {
        const errorMessage = data.error || "Не удалось обработать документ";
        toast({
          variant: "destructive",
          title: "Ошибка",
          description: errorMessage.includes("Quota exceeded") || errorMessage.includes("quota")
            ? "Превышен лимит запросов к Google Sheets. Пожалуйста, подождите минуту и попробуйте снова."
            : errorMessage,
        });
      }
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: error.message || "Не удалось обработать документ",
      });
    },
  });

  const handleFileSelect = useCallback((selectedFile: File) => {
    const allowedTypes = [
      "image/",
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
      "application/vnd.ms-excel", // .xls
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
      "application/msword" // .doc
    ];
    
    const isAllowed = allowedTypes.some(type => 
      type.endsWith("/") ? selectedFile.type.startsWith(type) : selectedFile.type === type
    );
    
    if (!isAllowed) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Пожалуйста, выберите изображение, PDF, Excel или Word файл",
      });
      return;
    }
    
    setFile(selectedFile);
    
    if (selectedFile.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setPreview(e.target?.result as string);
        setPreviewType("image");
      };
      reader.readAsDataURL(selectedFile);
    } else if (selectedFile.type.includes("spreadsheet") || selectedFile.type.includes("excel")) {
      // Excel preview
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: "array" });
          const firstSheet = workbook.SheetNames[0];
          if (firstSheet) {
            const sheet = workbook.Sheets[firstSheet];
            const range = XLSX.utils.decode_range(sheet["!ref"] || "A1");
            const preview = `Таблица: ${firstSheet}\nСтрок: ${range.e.r + 1}, Колонок: ${range.e.c + 1}`;
            setPreview(preview);
            setPreviewType("text");
          }
        } catch (error) {
          setPreview("Не удалось прочитать Excel файл");
          setPreviewType("text");
        }
      };
      reader.readAsArrayBuffer(selectedFile);
    } else if (selectedFile.type === "application/pdf") {
      // PDF preview - show file info
      setPreview(`PDF документ\nРазмер: ${(selectedFile.size / 1024).toFixed(2)} КБ\n\nСодержание будет извлечено при обработке`);
      setPreviewType("text");
    } else if (selectedFile.type.includes("word") || selectedFile.type.includes("document")) {
      // Word preview
      setPreview(`Word документ\nРазмер: ${(selectedFile.size / 1024).toFixed(2)} КБ\n\nСодержание будет извлечено при обработке`);
      setPreviewType("text");
    } else {
      setPreview(null);
      setPreviewType(null);
    }
  }, [toast]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile) {
        handleFileSelect(droppedFile);
      }
    },
    [handleFileSelect]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleSubmit = () => {
    if (file) {
      mutation.mutate(file);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Загрузка документа</DialogTitle>
          <DialogDescription>
            Загрузите квитанции об оплате или договоры для обработки AI.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {!file ? (
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              className={`flex flex-col items-center justify-center gap-4 rounded-md border-2 border-dashed p-12 transition-colors ${
                isDragging ? "border-primary bg-primary/5" : "border-border"
              }`}
              data-testid="dropzone-upload"
            >
              <Upload className="h-12 w-12 text-muted-foreground" />
              <div className="text-center">
                <p className="text-sm font-medium text-foreground">
                  Перетащите файл сюда или нажмите для выбора
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Поддерживаются: PNG, JPG, JPEG, PDF, Excel (.xlsx, .xls), Word (.doc, .docx)
                </p>
              </div>
              <input
                type="file"
                accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
                onChange={(e) => {
                  const selectedFile = e.target.files?.[0];
                  if (selectedFile) handleFileSelect(selectedFile);
                }}
                className="hidden"
                id="file-input"
                data-testid="input-file"
              />
              <Button
                variant="outline"
                onClick={() => document.getElementById("file-input")?.click()}
                data-testid="button-browse-files"
              >
                <FileText className="h-4 w-4 mr-2" />
                Выбрать файлы
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative rounded-md border border-card-border overflow-hidden">
                {preview && previewType === "image" ? (
                  <img
                    src={preview}
                    alt="Предпросмотр"
                    className="w-full h-auto max-h-[400px] object-contain"
                  />
                ) : preview && previewType === "text" ? (
                  <div className="flex flex-col items-center justify-center min-h-48 bg-muted p-4">
                    {file?.type.includes("spreadsheet") || file?.type.includes("excel") ? (
                      <FileSpreadsheet className="h-12 w-12 text-muted-foreground mb-2" />
                    ) : file?.type === "application/pdf" ? (
                      <FileText className="h-12 w-12 text-red-500 mb-2" />
                    ) : (
                      <File className="h-12 w-12 text-blue-500 mb-2" />
                    )}
                    <pre className="text-sm text-muted-foreground text-center whitespace-pre-wrap break-words font-mono">
                      {preview}
                    </pre>
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-48 bg-muted">
                    <FileText className="h-16 w-16 text-muted-foreground" />
                  </div>
                )}
                <Button
                  variant="destructive"
                  size="icon"
                  className="absolute top-2 right-2"
                  onClick={() => {
                    setFile(null);
                    setPreview(null);
                    setPreviewType(null);
                  }}
                  data-testid="button-remove-file"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate text-muted-foreground">{file.name}</span>
                <span className="text-muted-foreground shrink-0">
                  {(file.size / 1024).toFixed(2)} КБ
                </span>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={mutation.isPending}
                  data-testid="button-cancel-upload"
                >
                  Отмена
                </Button>
                <Button
                  onClick={handleSubmit}
                  disabled={mutation.isPending}
                  className="gap-2"
                  data-testid="button-submit-upload"
                >
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Обработка...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Обработать документ
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
