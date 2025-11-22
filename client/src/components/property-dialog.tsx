import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { MapPin, User, FileText, DollarSign, Calendar, StickyNote, Tag as TagIcon } from "lucide-react";
import type { UserSettings } from "@shared/schema";
import { Badge } from "@/components/ui/badge";

const propertyFormSchema = z.object({
  address: z.string().min(1, "Адрес обязателен"),
  tenant: z.string().min(1, "Арендатор обязателен"),
  contractDate: z.string().min(1, "Дата договора обязательна"),
  rentAmount: z.coerce.number().min(0, "Сумма аренды должна быть положительной"),
  paymentDueDate: z.string().optional(),
  paymentStatus: z.enum(["paid", "pending", "overdue"]),
  lastPaymentDate: z.string().optional(),
  notes: z.string().optional(),
  customFields: z.record(z.string(), z.any()).optional(),
});

type PropertyFormValues = z.infer<typeof propertyFormSchema>;

interface Property {
  id: string;
  address: string;
  tenant: string;
  contractDate: string;
  rentAmount: number;
  paymentDueDate: string;
  paymentStatus: "paid" | "pending" | "overdue";
  lastPaymentDate?: string;
  notes?: string;
  customFields?: Record<string, any>;
}

interface PropertyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  property?: Property | null;
}

interface Tag {
  id: string;
  name: string;
  color: string;
}

export function PropertyDialog({ open, onOpenChange, property }: PropertyDialogProps) {
  const { toast } = useToast();
  const isEditing = !!property;

  // Fetch user settings to get custom fields
  const { data: userSettings } = useQuery<UserSettings>({
    queryKey: ["/api/user-settings"],
  });

  // Fetch tags
  const { data: allTags = [] } = useQuery<Tag[]>({
    queryKey: ["/api/tags"],
  });

  // Fetch property tags
  const { data: propertyTags = [] } = useQuery<Tag[]>({
    queryKey: ["/api/property-tags", property?.id],
    enabled: !!property?.id,
  });

  // Use real custom fields from settings (not system fields like ID)
  const customFields = userSettings?.customFields || [];

  // Tag management
  const addTagMutation = useMutation({
    mutationFn: async (tagId: string) => {
      return apiRequest("POST", "/api/property-tags", {
        propertyId: property!.id,
        tagId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/property-tags", property?.id] });
    },
  });

  const removeTagMutation = useMutation({
    mutationFn: async (tagId: string) => {
      return apiRequest("DELETE", "/api/property-tags", {
        propertyId: property!.id,
        tagId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/property-tags", property?.id] });
    },
  });

  const form = useForm<PropertyFormValues>({
    resolver: zodResolver(propertyFormSchema),
    defaultValues: {
      address: "",
      tenant: "",
      contractDate: "",
      rentAmount: 0,
      paymentDueDate: "",
      paymentStatus: "pending",
      lastPaymentDate: "",
      notes: "",
      customFields: {},
    },
  });

  // Update form values when property changes
  useEffect(() => {
    if (property) {
      form.reset({
        address: property.address || "",
        tenant: property.tenant || "",
        contractDate: property.contractDate || "",
        rentAmount: property.rentAmount || 0,
        paymentDueDate: property.paymentDueDate || "",
        paymentStatus: property.paymentStatus || "pending",
        lastPaymentDate: property.lastPaymentDate || "",
        notes: property.notes || "",
        customFields: property.customFields || {},
      });
    } else {
      form.reset({
        address: "",
        tenant: "",
        contractDate: "",
        rentAmount: 0,
        paymentDueDate: "",
        paymentStatus: "pending",
        lastPaymentDate: "",
        notes: "",
        customFields: {},
      });
    }
  }, [property, form]);

  const createMutation = useMutation({
    mutationFn: async (data: PropertyFormValues) => {
      const res = await apiRequest("POST", "/api/properties", data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] });
      toast({
        title: "Успех",
        description: "Объект успешно создан",
      });
      onOpenChange(false);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось создать объект",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: PropertyFormValues) => {
      const res = await apiRequest("PUT", `/api/properties/${property?.id}`, data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/upcoming-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/debtors"] });
      toast({
        title: "Успех",
        description: "Объект успешно обновлен",
      });
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось обновить объект",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: PropertyFormValues) => {
    if (isEditing) {
      updateMutation.mutate(data);
    } else {
      createMutation.mutate(data);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="dialog-property">
        <DialogHeader>
          <DialogTitle data-testid="dialog-title">
            {isEditing ? "Редактировать объект" : "Добавить объект"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Измените данные объекта недвижимости"
              : "Добавьте новый объект недвижимости в Google Sheets"}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Основная информация */}
            <div className="space-y-4 p-4 bg-gradient-to-br from-green-50 to-transparent dark:from-green-950/20 rounded-lg border border-green-200 dark:border-green-800/30">
              <h3 className="text-sm font-semibold text-green-700 dark:text-green-300 flex items-center gap-2">
                <MapPin className="w-4 h-4" /> Основная информация
              </h3>
              
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Адрес объекта</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="ул. Вертковская, 20, Новосибирск"
                        {...field}
                        data-testid="input-address"
                        className="text-base"
                      />
                    </FormControl>
                    <FormDescription>Улица, номер дома, город</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="tenant"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium flex items-center gap-2">
                      <User className="w-4 h-4" /> Арендатор
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Иванов И.П."
                        {...field}
                        data-testid="input-tenant"
                        className="text-base"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Даты контракта */}
            <div className="space-y-4 p-4 bg-gradient-to-br from-blue-50 to-transparent dark:from-blue-950/20 rounded-lg border border-blue-200 dark:border-blue-800/30">
              <h3 className="text-sm font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-2">
                <Calendar className="w-4 h-4" /> Даты контракта
              </h3>
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="contractDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-medium">Дата договора</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          {...field}
                          data-testid="input-contract-date"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="lastPaymentDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-medium">Последний платеж</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          {...field}
                          data-testid="input-last-payment-date"
                        />
                      </FormControl>
                      <FormDescription className="text-xs">Необязательно</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Платежи */}
            <div className="space-y-4 p-4 bg-gradient-to-br from-purple-50 to-transparent dark:from-purple-950/20 rounded-lg border border-purple-200 dark:border-purple-800/30">
              <h3 className="text-sm font-semibold text-purple-700 dark:text-purple-300 flex items-center gap-2">
                <DollarSign className="w-4 h-4" /> Платежи
              </h3>
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="rentAmount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-medium">Сумма аренды</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder="30000"
                          {...field}
                          data-testid="input-rent-amount"
                          className="text-base"
                        />
                      </FormControl>
                      <FormDescription className="text-xs">В рублях (базовая валюта)</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="paymentDueDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="font-medium">Дата платежа</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          {...field}
                          data-testid="input-payment-due-date"
                        />
                      </FormControl>
                      <FormDescription className="text-xs">Необязательно</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="paymentStatus"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Статус платежа</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-payment-status" className="text-base">
                          <SelectValue placeholder="Выберите статус" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="paid">✓ Оплачено</SelectItem>
                        <SelectItem value="pending">⏳ Ожидается</SelectItem>
                        <SelectItem value="overdue">⚠️ Просрочено</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Теги */}
            {property && allTags.length > 0 && (
              <div className="space-y-4 p-4 bg-gradient-to-br from-pink-50 to-transparent dark:from-pink-950/20 rounded-lg border border-pink-200 dark:border-pink-800/30">
                <h3 className="text-sm font-semibold text-pink-700 dark:text-pink-300 flex items-center gap-2">
                  <TagIcon className="w-4 h-4" /> Теги
                </h3>
                <div className="flex flex-wrap gap-2">
                  {allTags.map((tag) => (
                    <Badge
                      key={tag.id}
                      style={{ backgroundColor: tag.color }}
                      className="cursor-pointer text-white"
                      onClick={() => {
                        if (propertyTags.some(t => t.id === tag.id)) {
                          removeTagMutation.mutate(tag.id);
                        } else {
                          addTagMutation.mutate(tag.id);
                        }
                      }}
                      data-testid={`badge-tag-${tag.id}`}
                    >
                      {tag.name}
                      {propertyTags.some(t => t.id === tag.id) && " ✓"}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Примечания */}
            <div className="space-y-4 p-4 bg-gradient-to-br from-amber-50 to-transparent dark:from-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800/30">
              <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-2">
                <StickyNote className="w-4 h-4" /> Примечания
              </h3>
              
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Дополнительная информация</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Добавьте любые заметки о объекте..."
                        {...field}
                        data-testid="input-notes"
                        className="min-h-20 text-base resize-none"
                      />
                    </FormControl>
                    <FormDescription className="text-xs">Необязательно</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Custom Fields Section */}
            {customFields.length > 0 && (
              <div className="space-y-4 p-4 bg-gradient-to-br from-indigo-50 to-transparent dark:from-indigo-950/20 rounded-lg border border-indigo-200 dark:border-indigo-800/30">
                <h3 className="text-sm font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                  <FileText className="w-4 h-4" /> Дополнительные поля
                </h3>
                <div className="space-y-3">
                  {customFields.map((customField) => {
                    const fieldName = customField.name;
                    const inputType = customField.type === "number" || customField.type === "money" ? "number" : customField.type === "date" ? "date" : "text";
                    
                    return (
                      <FormItem key={fieldName}>
                        <FormLabel className="font-medium">{fieldName}</FormLabel>
                        <FormControl>
                          <Input
                            type={inputType}
                            placeholder={`Введите ${fieldName}`}
                            value={(form.watch("customFields") as any)?.[fieldName] || ""}
                            onChange={(e) => {
                              const currentCustomFields = form.getValues("customFields") || {};
                              const value = customField.type === "number" || customField.type === "money"
                                ? parseFloat(e.target.value) || ""
                                : e.target.value;
                              form.setValue("customFields", {
                                ...currentCustomFields,
                                [fieldName]: value,
                              });
                            }}
                            data-testid={`input-custom-${fieldName}`}
                            className="text-base"
                          />
                        </FormControl>
                      </FormItem>
                    );
                  })}
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
                data-testid="button-cancel"
              >
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                data-testid="button-save"
              >
                {isPending ? "Сохранение..." : isEditing ? "Сохранить" : "Создать"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
