import type { Property } from "@shared/schema";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import * as XLSX from "xlsx";

interface ExportOptions {
  format: "csv" | "json" | "html" | "pdf";
  properties: Property[];
  filename?: string;
  visibleColumns?: Record<string, boolean>;
}

function propertyToCSVRow(property: Property, customFields: string[], visibleColumns?: Record<string, boolean>): string[] {
  const row: string[] = [];
  
  if (visibleColumns?.address !== false) row.push(property.address);
  if (visibleColumns?.tenant !== false) row.push(property.tenant);
  if (visibleColumns?.date !== false) row.push(property.contractDate);
  if (visibleColumns?.rent !== false) row.push(property.rentAmount.toString());
  row.push(property.paymentDueDate); // Always include payment due date
  if (visibleColumns?.status !== false) row.push(property.paymentStatus);
  row.push(property.lastPaymentDate || ""); // Always include last payment
  if (visibleColumns?.notes !== false) row.push(property.notes || "");

  for (const field of customFields) {
    if (visibleColumns?.[field] !== false) {
      row.push(property.customFields?.[field] || "");
    }
  }

  return row;
}

export function exportToCSV(options: ExportOptions): void {
  const { properties, filename = "properties", visibleColumns } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  // Get all custom fields
  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  ).filter(f => visibleColumns?.[f] !== false);

  const headers: string[] = [];
  if (visibleColumns?.address !== false) headers.push("Адрес");
  if (visibleColumns?.tenant !== false) headers.push("Арендатор");
  if (visibleColumns?.date !== false) headers.push("Дата договора");
  if (visibleColumns?.rent !== false) headers.push("Сумма аренды");
  headers.push("Срок оплаты");
  if (visibleColumns?.status !== false) headers.push("Статус");
  headers.push("Последняя оплата");
  if (visibleColumns?.notes !== false) headers.push("Примечания");
  headers.push(...customFields);

  const rows = properties.map(p => propertyToCSVRow(p, customFields, visibleColumns));

  const csv = [
    headers.join(","),
    ...rows.map(row =>
      row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(",")
    ),
  ].join("\n");

  downloadFile(csv, `${filename}.csv`, "text/csv");
}

export function exportToExcel(options: ExportOptions): void {
  const { properties, filename = "properties", visibleColumns } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  ).filter(f => visibleColumns?.[f] !== false);

  const headers: string[] = [];
  if (visibleColumns?.address !== false) headers.push("Адрес");
  if (visibleColumns?.tenant !== false) headers.push("Арендатор");
  if (visibleColumns?.date !== false) headers.push("Дата договора");
  if (visibleColumns?.rent !== false) headers.push("Сумма аренды");
  headers.push("Срок оплаты");
  if (visibleColumns?.status !== false) headers.push("Статус");
  headers.push("Последняя оплата");
  if (visibleColumns?.notes !== false) headers.push("Примечания");
  headers.push(...customFields);

  const rows = properties.map(p => {
    const row: any[] = [];
    if (visibleColumns?.address !== false) row.push(p.address);
    if (visibleColumns?.tenant !== false) row.push(p.tenant);
    if (visibleColumns?.date !== false) row.push(p.contractDate);
    if (visibleColumns?.rent !== false) row.push(p.rentAmount);
    row.push(p.paymentDueDate);
    if (visibleColumns?.status !== false) row.push(p.paymentStatus);
    row.push(p.lastPaymentDate || "");
    if (visibleColumns?.notes !== false) row.push(p.notes || "");
    row.push(...customFields.map(f => p.customFields?.[f] || ""));
    return row;
  });

  const data = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Объекты");

  XLSX.writeFile(wb, `${filename}.xlsx`);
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
  const { properties, filename = "properties", visibleColumns } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  ).filter(f => visibleColumns?.[f] !== false);

  const tableHeaders: string[] = [];
  if (visibleColumns?.address !== false) tableHeaders.push("Адрес");
  if (visibleColumns?.tenant !== false) tableHeaders.push("Арендатор");
  if (visibleColumns?.date !== false) tableHeaders.push("Дата договора");
  if (visibleColumns?.rent !== false) tableHeaders.push("Сумма аренды");
  tableHeaders.push("Срок оплаты");
  if (visibleColumns?.status !== false) tableHeaders.push("Статус");
  tableHeaders.push("Последняя оплата");
  if (visibleColumns?.notes !== false) tableHeaders.push("Примечания");
  tableHeaders.push(...customFields);

  const tableRows = properties
    .map(p => {
      const cells: string[] = [];
      if (visibleColumns?.address !== false) cells.push(p.address);
      if (visibleColumns?.tenant !== false) cells.push(p.tenant);
      if (visibleColumns?.date !== false) cells.push(p.contractDate);
      if (visibleColumns?.rent !== false) cells.push(String(p.rentAmount));
      cells.push(p.paymentDueDate);
      if (visibleColumns?.status !== false) cells.push(p.paymentStatus);
      cells.push(p.lastPaymentDate || "");
      if (visibleColumns?.notes !== false) cells.push(p.notes || "");
      cells.push(...customFields.map(f => p.customFields?.[f] || ""));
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
        ${tableHeaders.map(h => `<th>${h}</th>`).join("")}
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

export async function exportToPDF(options: ExportOptions): Promise<void> {
  const { properties, filename = "properties", visibleColumns } = options;

  if (properties.length === 0) {
    alert("Нет данных для экспорта");
    return;
  }

  const customFields = Array.from(
    new Set(properties.flatMap(p => Object.keys(p.customFields || {})))
  ).filter(f => visibleColumns?.[f] !== false);

  const tableHeaders: string[] = [];
  if (visibleColumns?.address !== false) tableHeaders.push("Адрес");
  if (visibleColumns?.tenant !== false) tableHeaders.push("Арендатор");
  if (visibleColumns?.date !== false) tableHeaders.push("Дата договора");
  if (visibleColumns?.rent !== false) tableHeaders.push("Сумма аренды");
  tableHeaders.push("Срок оплаты");
  if (visibleColumns?.status !== false) tableHeaders.push("Статус");
  tableHeaders.push("Последняя оплата");
  if (visibleColumns?.notes !== false) tableHeaders.push("Примечания");
  tableHeaders.push(...customFields);

  const tableRows = properties
    .map(p => {
      const cells: string[] = [];
      if (visibleColumns?.address !== false) cells.push(p.address);
      if (visibleColumns?.tenant !== false) cells.push(p.tenant);
      if (visibleColumns?.date !== false) cells.push(p.contractDate);
      if (visibleColumns?.rent !== false) cells.push(String(p.rentAmount));
      cells.push(p.paymentDueDate);
      if (visibleColumns?.status !== false) cells.push(p.paymentStatus);
      cells.push(p.lastPaymentDate || "");
      if (visibleColumns?.notes !== false) cells.push(p.notes || "");
      cells.push(...customFields.map(f => p.customFields?.[f] || ""));
      return `<tr>${cells.map(cell => `<td>${String(cell).replace(/</g, "&lt;")}</td>`).join("")}</tr>`;
    })
    .join("\n");

  const html = `
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Отчёт по объектам недвижимости</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 20px; }
    h1 { color: #1a7f1f; font-size: 24px; }
    table { border-collapse: collapse; width: 100%; margin-top: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 11px; }
    th { background-color: #d4f1d4; font-weight: bold; color: #1a7f1f; }
    tr:nth-child(even) { background-color: #f9f9f9; }
    .date { color: #666; font-size: 9px; margin-top: 20px; }
  </style>
</head>
<body>
  <h1>Отчёт по управлению недвижимостью</h1>
  <table>
    <thead>
      <tr>
        ${tableHeaders.map(h => `<th>${h}</th>`).join("")}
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

  const element = document.createElement("div");
  element.innerHTML = html;
  element.style.position = "absolute";
  element.style.left = "-9999px";
  document.body.appendChild(element);

  try {
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth - 20;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 10;

    pdf.addImage(imgData, "PNG", 10, position, imgWidth, imgHeight);
    heightLeft -= pageHeight - 20;

    while (heightLeft >= 0) {
      position = heightLeft - imgHeight + 10;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 10, position, imgWidth, imgHeight);
      heightLeft -= pageHeight - 20;
    }

    pdf.save(`${filename}.pdf`);
  } finally {
    document.body.removeChild(element);
  }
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
