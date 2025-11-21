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

function translateStatus(status: string): string {
  switch(status) {
    case "paid":
      return "Оплачено";
    case "pending":
      return "Ожидается";
    case "overdue":
      return "Просрочено";
    default:
      return status;
  }
}

function propertyToCSVRow(property: Property, customFields: string[], visibleColumns?: Record<string, boolean>): string[] {
  const row: string[] = [];
  
  if (visibleColumns?.address !== false) row.push(property.address);
  if (visibleColumns?.tenant !== false) row.push(property.tenant);
  if (visibleColumns?.date !== false) row.push(property.contractDate);
  if (visibleColumns?.rent !== false) row.push(property.rentAmount.toString());
  row.push(property.paymentDueDate); // Always include payment due date
  if (visibleColumns?.status !== false) row.push(translateStatus(property.paymentStatus));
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

  const headerLabels: string[] = [];
  const headerKeys: string[] = [];
  if (visibleColumns?.address !== false) {
    headerLabels.push("Адрес");
    headerKeys.push("address");
  }
  if (visibleColumns?.tenant !== false) {
    headerLabels.push("Арендатор");
    headerKeys.push("tenant");
  }
  if (visibleColumns?.date !== false) {
    headerLabels.push("Дата договора");
    headerKeys.push("contractDate");
  }
  if (visibleColumns?.rent !== false) {
    headerLabels.push("Сумма аренды");
    headerKeys.push("rentAmount");
  }
  headerLabels.push("Срок оплаты");
  headerKeys.push("paymentDueDate");
  if (visibleColumns?.status !== false) {
    headerLabels.push("Статус");
    headerKeys.push("paymentStatus");
  }
  headerLabels.push("Последняя оплата");
  headerKeys.push("lastPaymentDate");
  if (visibleColumns?.notes !== false) {
    headerLabels.push("Примечания");
    headerKeys.push("notes");
  }
  headerLabels.push(...customFields);
  headerKeys.push(...customFields);

  const rows = properties.map(p => {
    const row: any[] = [];
    if (visibleColumns?.address !== false) row.push(p.address);
    if (visibleColumns?.tenant !== false) row.push(p.tenant);
    if (visibleColumns?.date !== false) row.push(p.contractDate);
    if (visibleColumns?.rent !== false) row.push(p.rentAmount);
    row.push(p.paymentDueDate);
    if (visibleColumns?.status !== false) row.push(translateStatus(p.paymentStatus));
    row.push(p.lastPaymentDate || "");
    if (visibleColumns?.notes !== false) row.push(p.notes || "");
    row.push(...customFields.map(f => p.customFields?.[f] || ""));
    return row;
  });

  const data = [headerLabels, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  
  // Граница для всех ячеек
  const border = {
    left: { style: "thin", color: { rgb: "FFD3D3D3" } },
    right: { style: "thin", color: { rgb: "FFD3D3D3" } },
    top: { style: "thin", color: { rgb: "FFD3D3D3" } },
    bottom: { style: "thin", color: { rgb: "FFD3D3D3" } },
  };

  // Format header row - зелёный фон, белый текст, жирный
  const headerStyle = {
    fill: { fgColor: { rgb: "FF1a7f1f" } },
    font: { bold: true, color: { rgb: "FFFFFFFF" } },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border,
  };

  for (let i = 0; i < headerLabels.length; i++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c: i });
    ws[cellRef].fill = headerStyle.fill;
    ws[cellRef].font = headerStyle.font;
    ws[cellRef].alignment = headerStyle.alignment;
    ws[cellRef].border = headerStyle.border;
  }

  // Format data rows
  for (let r = 1; r < data.length; r++) {
    for (let c = 0; c < headerKeys.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      const key = headerKeys[c];
      const value = data[r][c];

      if (!ws[cellRef]) continue;

      // Добавляем границу всем ячейкам
      ws[cellRef].border = border;

      // Форматирование денежных полей
      if (key === "rentAmount" || (customFields.includes(key) && typeof value === "number")) {
        ws[cellRef].num_fmt = "#,##0.00";
      }

      // Форматирование статусов - цвета (проверяем русский текст)
      if (key === "paymentStatus") {
        if (value === "Оплачено") {
          ws[cellRef].fill = { fgColor: { rgb: "FFC6E0B5" } };
          ws[cellRef].font = { color: { rgb: "FF007400" }, bold: true };
        } else if (value === "Просрочено") {
          ws[cellRef].fill = { fgColor: { rgb: "FFFFCCCC" } };
          ws[cellRef].font = { color: { rgb: "FF9C0006" }, bold: true };
        } else if (value === "Ожидается") {
          ws[cellRef].fill = { fgColor: { rgb: "FFFFF2CC" } };
          ws[cellRef].font = { color: { rgb: "FF9C5700" }, bold: true };
        }
      }

      // Выравнивание для дат и чисел
      if (key === "contractDate" || key === "paymentDueDate" || key === "lastPaymentDate") {
        ws[cellRef].alignment = { horizontal: "center", vertical: "center" };
      }
      if (key === "rentAmount" || key === "paymentStatus") {
        ws[cellRef].alignment = { horizontal: "center", vertical: "center" };
      }
    }
  }

  // Автоширина колонок
  const colWidths = headerLabels.map((header, idx) => {
    const maxLength = Math.max(
      header.length,
      ...rows.map(row => String(row[idx] || "").length)
    );
    return { wch: Math.min(maxLength + 2, 30) };
  });
  ws["!cols"] = colWidths;

  // Высота заголовка
  ws["!rows"] = [{ hpx: 25 }];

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
      if (visibleColumns?.status !== false) cells.push(translateStatus(p.paymentStatus));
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
    h1 { color: #1a7f1f; }
    table { border-collapse: collapse; width: 100%; margin-top: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    th { background-color: #d4f1d4; font-weight: bold; color: #1a7f1f; }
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
      if (visibleColumns?.status !== false) cells.push(translateStatus(p.paymentStatus));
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
