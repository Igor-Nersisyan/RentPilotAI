import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Loader2, Sparkles, Plus, X } from "lucide-react";

interface FieldMappingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  spreadsheetId: string;
}

const BASE_CANONICAL_FIELDS = [
  { value: "address", label: "Адрес объекта" },
  { value: "tenant", label: "Арендатор" },
  { value: "contractDate", label: "Дата договора" },
  { value: "rentAmount", label: "Сумма аренды" },
  { value: "paymentDueDate", label: "Срок оплаты" },
  { value: "paymentStatus", label: "Статус оплаты" },
  { value: "lastPaymentDate", label: "Последняя оплата (необязательно)" },
  { value: "notes", label: "Примечания (необязательно)" },
];

// Available headers options including UNUSED
const getHeaderOptions = (headers: string[]) => [
  ...headers.filter((h) => h.toLowerCase() !== "id").map((h) => ({ value: h, label: h })),
  { value: "UNUSED", label: "Не использовать" },
];

export function FieldMappingDialog({
  open,
  onOpenChange,
  userId,
  spreadsheetId,
}: FieldMappingDialogProps) {
  const { toast } = useToast();
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [isGeneratingMapping, setIsGeneratingMapping] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);
  const mappingSourceRef = useRef<"none" | "existing" | "ai" | "manual">("none");
  const openRef = useRef(open);
  const [newMappings, setNewMappings] = useState<Array<{ id: string; header: string; field: string }>>([]);

  // Fetch user settings to get existing field mapping and custom fields
  const { 
    data: userSettings, 
    isLoading: isLoadingSettings,
    isSuccess: isSettingsSuccess,
  } = useQuery({
    queryKey: ["/api/user-settings", userId],
    enabled: open,
  });

  // Fetch headers from spreadsheet
  const { 
    data: headersData, 
    isLoading: isLoadingHeaders,
    isSuccess: isHeadersSuccess,
  } = useQuery<{ headers: string[] }>({
    queryKey: [`/api/google-sheets/headers/${userId}/${spreadsheetId}`],
    enabled: open && !!spreadsheetId,
  });

  const headers = headersData?.headers || [];
  
  interface UserSettings {
    userId: string;
    customFields?: Array<{ name: string; type: string }>;
    spreadsheetId?: string | null;
    fieldMapping?: Record<string, string> | null;
  }
  
  const typedUserSettings = userSettings as UserSettings | undefined;
  const existingMapping = typedUserSettings?.fieldMapping || {};
  const customFields = typedUserSettings?.customFields || [];
  const isLoading = isLoadingHeaders || isLoadingSettings;
  const bothLoaded = isSettingsSuccess && isHeadersSuccess;

  // Build canonical fields list including custom fields
  const CANONICAL_FIELDS = [
    ...BASE_CANONICAL_FIELDS,
    ...customFields.map((field) => ({
      value: `custom_${field.name}`,
      label: `${field.name} (пользовательское)`,
    })),
    { value: "UNUSED", label: "Не использовать" },
  ];

  // Track open state in ref for async checks
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // Generate AI mapping suggestion
  const generateAIMapping = async () => {
    if (headers.length === 0) return;

    setIsGeneratingMapping(true);
    try {
      const res = await apiRequest(
        "POST",
        "/api/field-mapping/suggest",
        { headers }
      );
      const data = await res.json();
      
      // CRITICAL: Check if dialog is still open before applying AI result
      if (!openRef.current) {
        console.log("[Field Mapping] AI response ignored - dialog was closed");
        return;
      }
      
      // Only update mapping if it hasn't been set from existing data or manually edited
      // Check ref value (current) instead of closure-captured value
      if (mappingSourceRef.current !== "existing" && mappingSourceRef.current !== "manual") {
        setMapping(data?.mapping || {});
        mappingSourceRef.current = "ai";
        console.log("[Field Mapping] AI mapping generated:", data?.mapping);
        
        toast({
          title: "AI маппинг создан",
          description: "Проверьте предложенное соответствие полей",
        });
      } else {
        console.log("[Field Mapping] AI response ignored - mapping already set from:", mappingSourceRef.current);
      }
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось создать маппинг",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingMapping(false);
    }
  };

  // Initialize mapping when both headers and settings are loaded
  useEffect(() => {
    // Reset state when dialog closes
    if (!open) {
      setHasInitialized(false);
      setMapping({});
      setNewMappings([]);
      mappingSourceRef.current = "none";
      return;
    }

    // CRITICAL: Wait for BOTH queries to succeed, not just !isLoading
    // This ensures existingMapping has fully resolved before deciding
    if (!bothLoaded || headers.length === 0 || hasInitialized) return;

    // If we have an existing mapping, use it (priority over AI)
    if (Object.keys(existingMapping).length > 0) {
      console.log("[Field Mapping] Loading existing mapping:", existingMapping);
      setMapping(existingMapping);
      mappingSourceRef.current = "existing";
      setHasInitialized(true);
    } else {
      // Only auto-generate if no existing mapping
      console.log("[Field Mapping] No existing mapping, generating AI suggestion");
      setHasInitialized(true);
      generateAIMapping();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bothLoaded, hasInitialized]);

  // Save mapping mutation
  const saveMappingMutation = useMutation({
    mutationFn: async (fieldMapping: Record<string, string>) => {
      return apiRequest(
        "POST",
        `/api/user-settings/${userId}/field-mapping`,
        { fieldMapping }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings", userId] });
      toast({
        title: "Сохранено",
        description: "Маппинг полей успешно настроен",
      });
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось сохранить маппинг",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    // Combine regular mapping with new custom mappings
    const combinedMapping = { ...mapping };
    
    // Add new custom mappings to the combined mapping
    newMappings.forEach((m) => {
      if (m.header && m.field) {
        combinedMapping[m.header] = m.field;
      }
    });

    // Filter out UNUSED fields before saving
    const cleanedMapping = Object.fromEntries(
      Object.entries(combinedMapping).filter(([_, value]) => value !== "UNUSED")
    );
    saveMappingMutation.mutate(cleanedMapping);
  };

  const handleMappingChange = (header: string, canonicalField: string) => {
    setMapping((prev) => ({
      ...prev,
      [header]: canonicalField,
    }));
    // Mark as manually edited to protect from AI overwrites
    mappingSourceRef.current = "manual";
  };

  const handleAddCustomMapping = () => {
    const id = Math.random().toString(36).substring(7);
    setNewMappings((prev) => [...prev, { id, header: "", field: "" }]);
  };

  const handleRemoveCustomMapping = (id: string) => {
    setNewMappings((prev) => prev.filter((m) => m.id !== id));
  };

  const handleCustomMappingHeaderChange = (id: string, header: string) => {
    setNewMappings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, header } : m))
    );
  };

  const handleCustomMappingFieldChange = (id: string, field: string) => {
    setNewMappings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, field } : m))
    );
  };

  // Get available headers (not yet mapped and not ID)
  const getMappedHeaders = () => {
    return new Set([
      ...Object.keys(mapping),
      ...newMappings.map((m) => m.header).filter((h) => h),
    ]);
  };

  const getAvailableHeaders = (currentHeader?: string) => {
    const mappedHeaders = getMappedHeaders();
    return headers.filter(
      (h) => (h === currentHeader || !mappedHeaders.has(h)) && h.toLowerCase() !== "id"
    );
  };

  // Get custom fields that can be mapped
  const getCustomFieldOptions = () => {
    return customFields.map((field) => ({
      value: `custom_${field.name}`,
      label: field.name,
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Настройка соответствия полей</DialogTitle>
          <DialogDescription>
            Укажите, какие колонки вашей таблицы соответствуют полям системы.
            <br />
            <strong>Примечание:</strong> ID объектов генерируется автоматически из номера строки таблицы.
            Дополнительные колонки можно пометить как "Не использовать".
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="ml-2 text-sm text-muted-foreground">
                Загрузка данных...
              </span>
            </div>
          ) : headers.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Заголовки не найдены в таблице
            </p>
          ) : (
            <>
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    mappingSourceRef.current = "none"; // Allow AI to override
                    generateAIMapping();
                  }}
                  disabled={isGeneratingMapping}
                  data-testid="button-regenerate-mapping"
                >
                  {isGeneratingMapping ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4 mr-2" />
                  )}
                  Переопределить с AI
                </Button>
              </div>

              <div className="space-y-3">
                {CANONICAL_FIELDS.filter((field) => field.value !== "UNUSED").map((field) => (
                  <div key={field.value} className="grid grid-cols-2 gap-4 items-center">
                    <Label className="text-sm font-medium">{field.label}</Label>
                    <Select
                      value={
                        Object.entries(mapping).find(([_, canonicalField]) => canonicalField === field.value)?.[0] || ""
                      }
                      onValueChange={(sheetHeader) => {
                        // Remove old mapping for this canonical field
                        const oldHeader = Object.entries(mapping).find(([_, cf]) => cf === field.value)?.[0];
                        if (oldHeader) {
                          const newMapping = { ...mapping };
                          delete newMapping[oldHeader];
                          setMapping(newMapping);
                        }
                        // Add new mapping
                        if (sheetHeader && sheetHeader !== "UNUSED") {
                          handleMappingChange(sheetHeader, field.value);
                        }
                      }}
                    >
                      <SelectTrigger data-testid={`select-mapping-${field.value}`}>
                        <SelectValue placeholder="Выберите колонку" />
                      </SelectTrigger>
                      <SelectContent>
                        {getHeaderOptions(headers).map((header) => (
                          <SelectItem key={header.value} value={header.value}>
                            {header.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}

                {customFields.length > 0 && (
                  <>
                    <div className="relative my-4">
                      <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t" />
                      </div>
                      <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-background px-2 text-muted-foreground">
                          Дополнительные поля
                        </span>
                      </div>
                    </div>

                    {newMappings.map((newMapping) => (
                      <div
                        key={newMapping.id}
                        className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end"
                      >
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">
                            Колонка таблицы
                          </Label>
                          <Select
                            value={newMapping.header}
                            onValueChange={(value) =>
                              handleCustomMappingHeaderChange(newMapping.id, value)
                            }
                          >
                            <SelectTrigger data-testid={`select-custom-header-${newMapping.id}`}>
                              <SelectValue placeholder="Выберите колонку" />
                            </SelectTrigger>
                            <SelectContent>
                              {getAvailableHeaders(newMapping.header).map((header) => (
                                <SelectItem key={header} value={header}>
                                  {header}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">
                            Кастомное поле
                          </Label>
                          <Select
                            value={newMapping.field}
                            onValueChange={(value) =>
                              handleCustomMappingFieldChange(newMapping.id, value)
                            }
                          >
                            <SelectTrigger data-testid={`select-custom-field-${newMapping.id}`}>
                              <SelectValue placeholder="Выберите поле" />
                            </SelectTrigger>
                            <SelectContent>
                              {getCustomFieldOptions().map((field) => (
                                <SelectItem key={field.value} value={field.value}>
                                  {field.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveCustomMapping(newMapping.id)}
                          data-testid={`button-remove-custom-${newMapping.id}`}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleAddCustomMapping}
                      disabled={getAvailableHeaders().length === 0}
                      data-testid="button-add-custom-mapping"
                      className="w-full"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Добавить привязку к кастомному полю
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid="button-cancel-mapping"
          >
            Отмена
          </Button>
          <Button
            onClick={handleSave}
            disabled={saveMappingMutation.isPending || headers.length === 0}
            data-testid="button-save-mapping"
          >
            {saveMappingMutation.isPending && (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            )}
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
