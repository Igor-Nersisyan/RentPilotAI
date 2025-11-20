import { Settings as SettingsIcon, Sheet, Database } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GoogleSheetsConnect } from "@/components/google-sheets-connect";

export default function SettingsPage() {

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight" data-testid="heading-settings">
          Настройки
        </h1>
        <p className="text-muted-foreground">
          Управление подключениями и настройками системы
        </p>
      </div>

      <Tabs defaultValue="sheets" className="space-y-4">
        <TabsList data-testid="tabs-settings">
          <TabsTrigger value="sheets" data-testid="tab-sheets">
            <Sheet className="h-4 w-4 mr-2" />
            Google Sheets
          </TabsTrigger>
          <TabsTrigger value="general" data-testid="tab-general">
            <SettingsIcon className="h-4 w-4 mr-2" />
            Общие
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sheets" className="space-y-4">
          <Card data-testid="card-sheets-connection">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sheet className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Подключение к Google Sheets</CardTitle>
              </div>
              <CardDescription>
                Подключите свою таблицу Google Sheets для хранения данных об объектах недвижимости
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GoogleSheetsConnect />
            </CardContent>
          </Card>

          <Card data-testid="card-sheets-info">
            <CardHeader>
              <CardTitle>Требования к таблице</CardTitle>
              <CardDescription>
                Ваша Google Sheets таблица должна содержать следующие данные
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <h4 className="font-medium mb-2">Обязательные колонки:</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Адрес объекта (например: "ул. Вертковская, 20, Новосибирск")</li>
                    <li>Арендатор (ФИО или название компании)</li>
                    <li>Дата договора</li>
                    <li>Сумма аренды (в рублях)</li>
                    <li>Срок оплаты (дата следующего платежа)</li>
                    <li>Статус оплаты (оплачено/ожидается/просрочено)</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-medium mb-2">Дополнительные колонки:</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Последняя оплата (дата)</li>
                    <li>Примечания</li>
                    <li>Любые другие колонки добавляйте прямо в таблице Google Sheets</li>
                  </ul>
                </div>

                <div className="bg-muted p-4 rounded-md">
                  <p className="text-sm font-medium mb-1">💡 Подсказка:</p>
                  <p className="text-sm text-muted-foreground">
                    Добавляйте колонки напрямую в таблице Google Sheets или попросите AI добавить их голосом/текстом.
                    После этого настройте их соответствие в маппинге колонок.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="general" className="space-y-4">
          <Card data-testid="card-general-info">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Информация о системе</CardTitle>
              </div>
              <CardDescription>
                Общая информация об AI-системе управления арендой
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <h4 className="font-medium">AI-возможности</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Обработка текстовых команд (GPT-5)</li>
                    <li>Распознавание голосовых команд (AssemblyAI)</li>
                    <li>Распознавание документов (GPT-5 Vision)</li>
                    <li>Автоматическое обновление Google Sheets</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h4 className="font-medium">Интеграции</h4>
                  <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                    <li>Google Sheets API (OAuth 2.0)</li>
                    <li>OpenAI API (GPT-5)</li>
                    <li>AssemblyAI API</li>
                    <li>OpenStreetMap (геокодирование)</li>
                  </ul>
                </div>
              </div>

              <div className="bg-muted p-4 rounded-md">
                <h4 className="font-medium mb-2">Безопасность данных</h4>
                <p className="text-sm text-muted-foreground">
                  Все данные хранятся в вашей Google Sheets таблице. Система использует OAuth 2.0
                  для безопасного доступа и автоматического обновления токенов. Токены доступа
                  хранятся в зашифрованной базе данных PostgreSQL.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-medium">Версия системы</h4>
                <p className="text-sm text-muted-foreground">
                  v1.0.0 - AI-Управляющий арендой помещений
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
