import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileSpreadsheet, CheckCircle2, AlertCircle, Settings, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { FieldMappingDialog } from "@/components/field-mapping-dialog";
import type { UserSettingsDB, SpreadsheetInfo } from "@shared/schema";

export function GoogleSheetsConnect() {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState<string>("");
  const [isMappingDialogOpen, setIsMappingDialogOpen] = useState(false);
  const [isDisconnectDialogOpen, setIsDisconnectDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isUserDisconnected, setIsUserDisconnected] = useState(false);

  // Check localStorage on mount to see if user manually disconnected
  useEffect(() => {
    const disconnected = localStorage.getItem("gs_user_disconnected") === "true";
    setIsUserDisconnected(disconnected);
  }, []);

  const { data: userSettings, isLoading: isLoadingSettings, refetch: refetchUserSettings } = useQuery<UserSettingsDB>({
    queryKey: ["/api/user-settings"],
    queryFn: async () => {
      const response = await fetch(`/api/user-settings`, {
        credentials: 'include'  // CRITICAL: Send cookies to maintain session across popup
      });
      if (!response.ok) throw new Error("Failed to load settings");
      return response.json();
    },
    staleTime: 0,  // Always consider data stale to ensure OAuth changes are reflected immediately
  });

  const { data: spreadsheets, isLoading: isLoadingSpreadsheets, error: spreadsheetsError } = useQuery<SpreadsheetInfo[]>({
    queryKey: ["/api/google-sheets/list"],
    queryFn: async () => {
      const response = await fetch(`/api/google-sheets/list`, {
        credentials: 'include'  // CRITICAL: Send cookies to maintain session
      });
      if (!response.ok) {
        if (response.status === 401) return [];
        const errorData = await response.json().catch(() => ({ error: "Failed to load spreadsheets" }));
        throw new Error(errorData.error || "Failed to load spreadsheets");
      }
      return response.json();
    },
    enabled: !!userSettings?.oauthTokens && !isUserDisconnected,
    retry: false,
    staleTime: 0,  // Always consider data stale to force refetch when enabled changes
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      // Get current user ID - from settings or fallback to session (will work in preview)
      const userId = userSettings?.userId;
      if (!userId) {
        throw new Error('Unable to get current user ID');
      }
      
      // Get OAuth URL from backend
      console.log(`[OAuth] Fetching auth URL for userId: ${userId}`);
      const urlResponse = await fetch(`/api/google-sheets/auth-url?uid=${encodeURIComponent(userId)}`, {
        credentials: 'include'
      });
      
      if (!urlResponse.ok) {
        throw new Error('Failed to get authorization URL');
      }
      
      const { url: authUrl } = await urlResponse.json();
      console.log(`[OAuth] Got auth URL, opening popup...`);
      
      // Open Google OAuth authorization directly in popup
      const authWindow = window.open(authUrl, 'GoogleAuth', 'width=600,height=800');
      
      if (!authWindow) {
        throw new Error('Ошибка открытия окна авторизации. Проверьте блокировку всплывающих окон.');
      }
      
      console.log(`[OAuth] Popup opened, waiting for callback...`);
      
      return new Promise<any>((resolve, reject) => {
        let timeoutId: ReturnType<typeof setTimeout>;
        let verifyInterval: ReturnType<typeof setInterval>;
        let messageHandlerActive = false;
        
        const checkPopupClosed = () => {
          try {
            return authWindow.closed;
          } catch (e) {
            return true;
          }
        };
        
        const verifyTokensSaved = () => {
          let popupCheckAttempts = 0;
          let verifyAttempts = 0;
          
          verifyInterval = setInterval(async () => {
            popupCheckAttempts++;
            verifyAttempts++;
            
            // Check if popup closed
            if (checkPopupClosed()) {
              console.log('[OAuth] Popup closed, waiting for tokens to sync...');
              // Keep checking for a bit after popup closes
              if (popupCheckAttempts > 5 && verifyAttempts > 15) {
                cleanup();
                reject(new Error('Окно авторизации закрыто, но токены не сохранены'));
                return;
              }
            }
            
            try {
              const response = await fetch(`/api/google-sheets/verify`, { 
                method: 'POST',
                credentials: 'include'  // CRITICAL: Send cookies to maintain session
              });
              if (response.ok) {
                const data = await response.json();
                if (data.connected) {
                  console.log('[OAuth] ✅ Tokens verified successfully!');
                  cleanup();
                  resolve(data);
                  return;
                }
              }
            } catch (e) {
              console.log('[OAuth] Verify check failed, retrying...');
            }
            
            // Timeout after 30 seconds of checking
            if (verifyAttempts >= 30) {
              cleanup();
              reject(new Error('Истекло время ожидания авторизации'));
            }
          }, 1000);
        };
        
        // Listen for postMessage from popup (faster than polling)
        const handleMessage = (event: MessageEvent) => {
          if (event.data?.type === 'oauth_success') {
            console.log('[OAuth] Received success message from popup');
            // Check tokens immediately
            fetch(`/api/google-sheets/verify`, { 
              method: 'POST',
              credentials: 'include'
            })
              .then(res => res.json())
              .then(data => {
                if (data.connected) {
                  console.log('[OAuth] ✅ Tokens verified after postMessage!');
                  cleanup();
                  resolve(data);
                }
              })
              .catch(e => console.log('[OAuth] Verify after postMessage failed:', e));
          }
        };
        
        if (!messageHandlerActive) {
          window.addEventListener('message', handleMessage);
          messageHandlerActive = true;
          console.log('[OAuth] Message listener registered');
        }
        
        // Start verification immediately
        verifyTokensSaved();
        
        const cleanup = () => {
          clearTimeout(timeoutId);
          clearInterval(verifyInterval);
          if (messageHandlerActive) {
            window.removeEventListener('message', handleMessage);
            messageHandlerActive = false;
          }
          try {
            if (authWindow && !authWindow.closed) {
              authWindow.close();
            }
          } catch (e) {
            // Window already closed
          }
        };
        
        // Overall timeout after 2 minutes
        timeoutId = setTimeout(() => {
          cleanup();
          reject(new Error('Истекло время ожидания авторизации (2 минуты)'));
        }, 120000);
      });
    },
    onSuccess: () => {
      // Clear the user disconnect flag when they connect
      localStorage.removeItem("gs_user_disconnected");
      setIsUserDisconnected(false);
      
      // Refetch user settings and spreadsheets
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/google-sheets/list"] });
      
      setTimeout(() => {
        refetchUserSettings();
        queryClient.refetchQueries({ queryKey: ["/api/google-sheets/list"] });
      }, 200);
      
      toast({
        title: "Google Sheets подключен",
        description: "Теперь выберите таблицу для работы",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка подключения",
        description: error.message || "Ошибка подключения к Google Sheets",
        variant: "destructive",
      });
    },
  });

  const createTemplateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/google-sheets/create-template`, {});
      return await res.json();
    },
    onSuccess: (data: { id: string; name: string; url: string }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/google-sheets/list"] });
      toast({
        title: "Таблица создана!",
        description: `Создана таблица "${data.name}". Теперь выберите её для подключения.`,
      });
    },
    onError: () => {
      toast({
        title: "Ошибка создания таблицы",
        description: "Не удалось создать шаблонную таблицу",
        variant: "destructive",
      });
    },
  });

  const selectSpreadsheetMutation = useMutation({
    mutationFn: async (spreadsheetId: string) => {
      const spreadsheet = spreadsheets?.find((s) => s.id === spreadsheetId);
      const response = await fetch(`/api/user-settings/spreadsheet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spreadsheetId,
          spreadsheetName: spreadsheet?.name,
        }),
      });
      if (!response.ok) throw new Error("Failed to update spreadsheet");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/properties"] });
      toast({
        title: "Таблица подключена",
        description: "Теперь настройте соответствие полей",
      });
      setIsOpen(false);
      // Open field mapping dialog after selecting spreadsheet
      setIsMappingDialogOpen(true);
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось подключить таблицу",
        variant: "destructive",
      });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/google-sheets/disconnect", {});
      return await res.json();
    },
    onSuccess: async () => {
      // Set flag in localStorage to track user manually disconnected
      localStorage.setItem("gs_user_disconnected", "true");
      setIsUserDisconnected(true);
      
      // Force immediate refetch to update UI with cleared data
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["/api/user-settings"] }),
        queryClient.refetchQueries({ queryKey: ["/api/google-sheets/list"] }),
        queryClient.refetchQueries({ queryKey: ["/api/properties"] }),
      ]);
      toast({
        title: "Отключено",
        description: "Вы отключились от Google Sheets",
      });
      setIsOpen(false);
      setIsDisconnectDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось отключиться",
        variant: "destructive",
      });
    },
  });

  const deleteSpreadsheetMutation = useMutation({
    mutationFn: async (spreadsheetId: string) => {
      const res = await apiRequest("POST", "/api/google-sheets/delete-spreadsheet", { spreadsheetId });
      return await res.json();
    },
    onSuccess: async () => {
      // Refetch spreadsheets list to remove deleted one
      queryClient.invalidateQueries({ queryKey: ["/api/google-sheets/list"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-settings"] });
      
      setSelectedSpreadsheetId("");
      toast({
        title: "Таблица удалена",
        description: "Таблица успешно удалена из Google Drive",
      });
      setIsDeleteDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось удалить таблицу",
        variant: "destructive",
      });
    },
  });

  const isConnected = !!userSettings?.oauthTokens && !isUserDisconnected;
  const hasSpreadsheet = !!userSettings?.spreadsheetId;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant={isConnected ? "outline" : "default"}
          data-testid="button-google-sheets-connect"
          onClick={() => setIsOpen(true)}
        >
          <FileSpreadsheet className="w-4 h-4 mr-2" />
          {hasSpreadsheet ? "Сменить таблицу" : "Подключить Google Sheets"}
        </Button>
      </DialogTrigger>
      <DialogContent data-testid="dialog-google-sheets-connect">
        <DialogHeader>
          <DialogTitle>Подключение Google Sheets</DialogTitle>
          <DialogDescription>
            {!isConnected
              ? "Предоставьте доступ к вашим Google Sheets для управления объектами недвижимости"
              : "Выберите таблицу для работы с приложением"}
          </DialogDescription>
        </DialogHeader>

        {isLoadingSettings ? (
          <div className="py-8 text-center text-muted-foreground">
            Загрузка настроек...
          </div>
        ) : !isConnected ? (
          <div className="space-y-4">
            <div className="p-4 border rounded-md bg-muted/50">
              <div className="flex items-start space-x-3">
                <AlertCircle className="w-5 h-5 text-primary mt-0.5" />
                <div className="text-sm space-y-2">
                  <p className="font-medium">Что нужно сделать:</p>
                  <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                    <li>Нажмите кнопку "Войти через Google"</li>
                    <li>Выберите аккаунт Google</li>
                    <li>Предоставьте доступ к Google Sheets</li>
                    <li>Выберите вашу таблицу из списка</li>
                  </ol>
                </div>
              </div>
            </div>

            <Button
              className="w-full"
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
              data-testid="button-oauth-start"
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              {connectMutation.isPending ? "Подключение..." : "Войти через Google"}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {hasSpreadsheet && (
              <div className="p-4 border rounded-md bg-muted/50">
                <div className="flex items-start space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium">Текущая таблица</p>
                    <p className="text-muted-foreground mt-1">
                      {userSettings.spreadsheetName || userSettings.spreadsheetId}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Выберите таблицу</label>
              {spreadsheetsError ? (
                <div className="p-4 border border-destructive/50 rounded-md bg-destructive/10 space-y-2">
                  <div className="flex items-start space-x-3">
                    <AlertCircle className="w-5 h-5 text-destructive mt-0.5" />
                    <div className="text-sm space-y-2">
                      <p className="font-medium text-destructive">Ошибка доступа к Google Drive API</p>
                      <p className="text-muted-foreground">
                        {(spreadsheetsError as Error).message}
                      </p>
                      <div className="text-xs text-muted-foreground space-y-1">
                        <p className="font-medium">Как исправить:</p>
                        <ol className="list-decimal list-inside space-y-1 ml-2">
                          <li>Откройте <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">Google Cloud Console</a></li>
                          <li>Включите Google Drive API для вашего проекта</li>
                          <li>Включите Google Sheets API для вашего проекта</li>
                          <li>Вернитесь и нажмите "Повторить"</li>
                        </ol>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full mt-2"
                    onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/google-sheets/list"] })}
                    data-testid="button-retry-spreadsheets"
                  >
                    Повторить
                  </Button>
                </div>
              ) : isLoadingSpreadsheets ? (
                <div className="py-4 text-center text-muted-foreground text-sm">
                  Загрузка таблиц...
                </div>
              ) : !spreadsheets || spreadsheets.length === 0 ? (
                <div className="py-4 text-center text-muted-foreground text-sm">
                  Таблицы не найдены. Создайте таблицу в Google Sheets.
                </div>
              ) : (
                <Select
                  value={selectedSpreadsheetId}
                  onValueChange={setSelectedSpreadsheetId}
                  disabled={selectSpreadsheetMutation.isPending}
                >
                  <SelectTrigger data-testid="select-spreadsheet">
                    <SelectValue placeholder="Выберите таблицу..." />
                  </SelectTrigger>
                  <SelectContent>
                    {spreadsheets.map((sheet) => (
                      <SelectItem
                        key={sheet.id}
                        value={sheet.id}
                        data-testid={`option-spreadsheet-${sheet.id}`}
                      >
                        {sheet.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => selectSpreadsheetMutation.mutate(selectedSpreadsheetId)}
                  disabled={!selectedSpreadsheetId || selectSpreadsheetMutation.isPending || !!spreadsheetsError}
                  data-testid="button-select-spreadsheet"
                >
                  Выбрать таблицу
                </Button>

                {selectedSpreadsheetId && (
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setIsDeleteDialogOpen(true)}
                    disabled={deleteSpreadsheetMutation.isPending}
                    data-testid="button-delete-spreadsheet"
                    title="Удалить таблицу"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}

                {hasSpreadsheet && (
                  <Button
                    variant="outline"
                    onClick={() => setIsMappingDialogOpen(true)}
                    data-testid="button-configure-fields"
                  >
                    <Settings className="w-4 h-4" />
                  </Button>
                )}
              </div>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">или</span>
                </div>
              </div>

              <div className="p-4 border rounded-md bg-muted/30 space-y-3">
                <div className="text-sm">
                  <p className="font-medium mb-1">Создать таблицу по шаблону</p>
                  <p className="text-muted-foreground text-xs">
                    Будет создана новая таблица со всеми необходимыми колонками
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => createTemplateMutation.mutate()}
                  disabled={createTemplateMutation.isPending}
                  data-testid="button-create-template"
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2" />
                  {createTemplateMutation.isPending ? "Создание..." : "Создать шаблонную таблицу"}
                </Button>
              </div>

              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setIsDisconnectDialogOpen(true)}
                disabled={disconnectMutation.isPending}
                data-testid="button-disconnect-oauth"
              >
                Отключиться
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>

    {hasSpreadsheet && (
      <FieldMappingDialog
        open={isMappingDialogOpen}
        onOpenChange={setIsMappingDialogOpen}
        spreadsheetId={userSettings?.spreadsheetId || ""}
      />
    )}

    <AlertDialog open={isDisconnectDialogOpen} onOpenChange={setIsDisconnectDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Отключиться от Google Sheets?</AlertDialogTitle>
          <AlertDialogDescription>
            Вы потеряете доступ к таблице, но данные в приложении сохранятся. Вы сможете подключиться заново когда угодно.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              disconnectMutation.mutate();
              setIsDisconnectDialogOpen(false);
            }}
            disabled={disconnectMutation.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {disconnectMutation.isPending ? "Отключение..." : "Отключиться"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить таблицу?</AlertDialogTitle>
          <AlertDialogDescription>
            Таблица будет безвозвратно удалена из Google Drive. Эту операцию нельзя отменить.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (selectedSpreadsheetId) {
                deleteSpreadsheetMutation.mutate(selectedSpreadsheetId);
              }
            }}
            disabled={deleteSpreadsheetMutation.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete-spreadsheet"
          >
            {deleteSpreadsheetMutation.isPending ? "Удаление..." : "Удалить"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

  </>
  );
}
