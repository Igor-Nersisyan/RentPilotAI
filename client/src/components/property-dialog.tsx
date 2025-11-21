import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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
import type { UserSettings } from "@shared/schema";

const propertyFormSchema = z.object({
  address: z.string().min(1, "Адрес обязателен"),
  tenant: z.string().min(1, "Арендатор обязателен"),
  contractDate: z.string().min(1, "Дата договора обязательна"),
  rentAmount: z.coerce.number().min(0, "Сумма аренды должна быть положительной"),
  paymentDueDate: z.string().min(1, "Дата платежа обязательна"),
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

export function PropertyDialog({ open, onOpenChange, property }: PropertyDialogProps) {
  const { toast } = useToast();
  const isEditing = !!property;

  // Fetch user settings to get custom fields
  const { data: userSettings } = useQuery<UserSettings>({
    queryKey: ["/api/user-settings"],
  });

  // Use real custom fields from settings (not system fields like ID)
  const customFields = userSettings?.customFields || [];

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
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Адрес</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="ул. Вертковская, 20, Новосибирск"
                      {...field}
                      data-testid="input-address"
                    />
                  </FormControl>
                  <FormDescription>
                    Формат: улица, номер дома, город
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="tenant"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Арендатор</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Иванов И.П."
                      {...field}
                      data-testid="input-tenant"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="contractDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Дата договора</FormLabel>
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
                name="rentAmount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Сумма аренды (₽)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="30000"
                        {...field}
                        data-testid="input-rent-amount"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="paymentDueDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Дата платежа</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        {...field}
                        data-testid="input-payment-due-date"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="paymentStatus"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Статус платежа</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-payment-status">
                          <SelectValue placeholder="Выберите статус" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="paid">Оплачено</SelectItem>
                        <SelectItem value="pending">Ожидается</SelectItem>
                        <SelectItem value="overdue">Просрочено</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="lastPaymentDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Последний платеж (необязательно)</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      {...field}
                      data-testid="input-last-payment-date"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Примечания (необязательно)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Дополнительная информация"
                      {...field}
                      data-testid="input-notes"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Custom Fields Section */}
            {customFields.length > 0 && (
              <div className="space-y-4 pt-4 border-t">
                <h3 className="text-sm font-medium">Дополнительные поля</h3>
                {customFields.map((customField) => {
                  const fieldName = customField.name;
                  const inputType = customField.type === "number" || customField.type === "money" ? "number" : customField.type === "date" ? "date" : "text";
                  
                  return (
                    <div key={fieldName}>
                      <FormLabel>{fieldName}</FormLabel>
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
                        />
                      </FormControl>
                    </div>
                  );
                })}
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
