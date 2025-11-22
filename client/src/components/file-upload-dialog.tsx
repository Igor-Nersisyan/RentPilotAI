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
import { Upload, Loader2, FileText, X, FileSpreadsheet, File, Loader } from "lucide-react";
import type { DocumentProcessingResult } from "@shared/schema";
import * as XLSX from "xlsx";

interface PreviewData {
  loading?: boolean;
  error?: string;
  type?: "excel" | "word" | "pdf" | "pdf-image";
  sheetName?: string;
  rowCount?: number;
  colCount?: number;
  headers?: string[];
  rows?: any[];
  fileSize?: string;
  content?: string;
  totalLines?: number;
  numPages?: string;
  image?: string;
}

function PreviewRenderer({ preview }: { preview: string }) {
  try {
    const data: PreviewData = JSON.parse(preview);
    
    if (data.loading) {
      return (
        <div className="flex flex-col items-center justify-center h-48 gap-3">
          <Loader className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Загрузка превью...</p>
        </div>
      );
    }
    
    if (data.error) {
      return (
        <div className="flex items-center justify-center h-48 text-red-500 text-sm">
          {data.error}
        </div>
      );
    }
    
    if (data.type === "excel" && data.headers) {
      // Show first N columns only to avoid horizontal scroll
      const visibleCols = data.headers.slice(0, 4);
      const hiddenCols = (data.colCount || 0) - visibleCols.length;
      
      return (
        <div className="p-3 overflow-auto max-h-[400px]">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            {data.sheetName} • {data.rowCount} строк • {data.colCount} колонок
          </div>
          <div className="overflow-x-auto border rounded">
            <table className="text-[11px] border-collapse w-full">
              <thead>
                <tr className="bg-muted">
                  {visibleCols.map((h) => (
                    <th key={h} className="border-b border-r border-border px-1.5 py-1 text-left font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                  {hiddenCols > 0 && (
                    <th className="border-b border-border px-1.5 py-1 text-muted-foreground italic">
                      +{hiddenCols} ещё
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.rows?.map((row, i) => (
                  <tr key={i} className="hover:bg-muted/50">
                    {visibleCols.map((h) => (
                      <td key={`${i}-${h}`} className="border-b border-r border-border px-1.5 py-0.5 truncate max-w-[120px]">
                        {String(row[h] || "")}
                      </td>
                    ))}
                    {hiddenCols > 0 && (
                      <td className="border-b border-border px-1.5 py-0.5 text-muted-foreground text-center">···</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(data.rowCount || 0) > 5 && (
            <div className="mt-2 text-xs text-muted-foreground">
              ... ещё {(data.rowCount || 0) - 5} строк
            </div>
          )}
        </div>
      );
    }
    
    if (data.type === "word") {
      return (
        <div className="p-4 max-h-[400px] overflow-auto">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            Word • {data.fileSize} КБ
          </div>
          <div className="text-sm leading-relaxed font-serif text-foreground/90 whitespace-pre-wrap break-words">
            {data.content}
          </div>
          {(data.totalLines || 0) > 20 && (
            <div className="mt-2 text-xs text-muted-foreground">
              ... и ещё {(data.totalLines || 0) - 20} строк
            </div>
          )}
        </div>
      );
    }
    
    if (data.type === "pdf-image" && data.image) {
      return (
        <div className="p-2 max-h-[400px] overflow-auto flex flex-col items-center">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            PDF • {data.fileSize} КБ
          </div>
          <img 
            src={data.image} 
            alt="PDF превью" 
            className="max-w-full h-auto max-h-[350px] object-contain border border-border rounded"
          />
        </div>
      );
    }
    
    if (data.type === "pdf") {
      return (
        <div className="p-4 max-h-[400px] overflow-auto">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            PDF • {data.fileSize} КБ
          </div>
          <div className="text-xs text-muted-foreground italic">
            {data.content}
          </div>
        </div>
      );
    }
    
    return null;
  } catch (e) {
    return <div className="p-4 text-sm text-red-500">Ошибка загрузки превью</div>;
  }
}

interface FileUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FileUploadDialog({ open, onOpenChange }: FileUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<"image" | "text" | "html" | null>(null);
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
    } else {
      // For document files, upload to get preview from server
      setPreview(JSON.stringify({ loading: true }));
      setPreviewType("html");
      
      const formData = new FormData();
      formData.append("file", selectedFile);
      
      fetch("/api/preview-document", {
        method: "POST",
        body: formData,
      })
        .then(res => res.json())
        .then((data: any) => {
          setPreview(JSON.stringify(data));
          setPreviewType("html");
        })
        .catch((error) => {
          console.error("Preview error:", error);
          setPreview(JSON.stringify({ error: "Ошибка загрузки превью" }));
          setPreviewType("html");
        });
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
              <div className="rounded-md border border-card-border overflow-hidden">
                {preview && previewType === "image" ? (
                  <img
                    src={preview}
                    alt="Предпросмотр"
                    className="w-full h-auto max-h-[400px] object-contain"
                  />
                ) : preview && previewType === "html" ? (
                  <PreviewRenderer preview={preview} />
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
              </div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate text-muted-foreground">{file.name}</span>
                <span className="text-muted-foreground shrink-0">
                  {(file.size / 1024).toFixed(2)} КБ
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="destructive"
                  size="icon"
                  onClick={() => {
                    setFile(null);
                    setPreview(null);
                    setPreviewType(null);
                  }}
                  data-testid="button-remove-file"
                  disabled={mutation.isPending}
                >
                  <X className="h-4 w-4" />
                </Button>
                <div className="flex gap-2">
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
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
