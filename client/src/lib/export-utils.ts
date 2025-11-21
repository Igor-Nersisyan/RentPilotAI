import type { Property } from "@shared/schema";

interface ExportOptions {
  format: "csv" | "json" | "html";
  properties: Property[];
  filename?: string;
}

function propertyToCSVRow(property: Property, customFields: string[]): string[] {
  const row = [
    property.address,
    property.tenant,
    property.contractDate,
    property.rentAmount.toString(),
    property.paymentDueDate,
    property.paymentStatus,
    property.lastPaymentDate || "",
    property.daysOverdue || "",
    property.notes || "",
  ];

  for (const field of customFields) {
    row.push(property.customFields?.[field] || "");
  }

  return row;
}

export function exportToCSV(options: ExportOptions): void {
  const { properties, filename = "properties" } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  // Get all custom fields
  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  );

  const headers = [
    "Адрес",
    "Арендатор",
    "Дата договора",
    "Сумма аренды",
    "Срок оплаты",
    "Статус",
    "Последняя оплата",
    "Дней просрочки",
    "Примечания",
    ...customFields,
  ];

  const rows = properties.map(p => propertyToCSVRow(p, customFields));

  const csv = [
    headers.join(","),
    ...rows.map(row =>
      row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(",")
    ),
  ].join("\n");

  downloadFile(csv, `${filename}.csv`, "text/csv");
}

export function exportToJSON(options: ExportOptions): void {
  const { properties, filename = "properties" } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  const json = JSON.stringify(properties, null, 2);
  downloadFile(json, `${filename}.json`, "application/json");
}

export function exportToHTML(options: ExportOptions): void {
  const { properties, filename = "properties" } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  );

  const tableRows = properties
    .map(p => {
      const cells = [
        p.address,
        p.tenant,
        p.contractDate,
        p.rentAmount,
        p.paymentDueDate,
        p.paymentStatus,
        p.lastPaymentDate || "",
        p.daysOverdue || "",
        p.notes || "",
        ...customFields.map(f => p.customFields?.[f] || ""),
      ];
      return `<tr>${cells.map(cell => `<td>${String(cell).replace(/</g, "&lt;")}</td>`).join("")}</tr>`;
    })
    .join("\n");

  const html = `
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Отчёт по объектам недвижимости</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; }
    h1 { color: #333; }
    table { border-collapse: collapse; width: 100%; margin-top: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    th { background-color: #f2f2f2; font-weight: bold; }
    tr:nth-child(even) { background-color: #f9f9f9; }
    .date { color: #666; font-size: 0.9em; margin-top: 20px; }
  </style>
</head>
<body>
  <h1>Отчёт по управлению недвижимостью</h1>
  <table>
    <thead>
      <tr>
        <th>Адрес</th>
        <th>Арендатор</th>
        <th>Дата договора</th>
        <th>Сумма аренды</th>
        <th>Срок оплаты</th>
        <th>Статус</th>
        <th>Последняя оплата</th>
        <th>Дней просрочки</th>
        <th>Примечания</th>
        ${customFields.map(f => `<th>${f}</th>`).join("")}
      </tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>
  <p class="date">Отчёт сгенерирован: ${new Date().toLocaleString("ru-RU")}</p>
</body>
</html>
  `;

  downloadFile(html, `${filename}.html`, "text/html");
}

function downloadFile(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
