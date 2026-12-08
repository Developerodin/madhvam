import {
  FILE_STATE_LABELS,
  countryLabel,
  deviceName,
  impressionShare,
  positionBand,
} from "./display";
import { formatIst } from "./dates";
import { formatCtr, formatInt, formatPosition, formatShare } from "./format";
import {
  SEARCH_TYPE_LABELS,
  type DashboardData,
  type GscReport,
} from "./types";

export type ColumnFormat = "int" | "ctr" | "position" | "text";

export type Column = {
  header: string;
  width: number;
  format?: ColumnFormat;
};

export type Cell = string | number | null;

export type TableBlock = {
  kind: "table";
  title?: string;
  columns: Column[];
  rows: Cell[][];
};

export type NoteBlock = { kind: "note"; text: string };

export type BarsBlock = {
  kind: "bars";
  title: string;
  rows: { label: string; value: number; display: string }[];
};

export type Block = NoteBlock | TableBlock | BarsBlock;
export type ReportSheet = { name: string; blocks: Block[] };

const METRIC_COLUMNS: Column[] = [
  { header: "Clicks", width: 14, format: "int" },
  { header: "Impressions", width: 16, format: "int" },
  { header: "CTR", width: 12, format: "ctr" },
  { header: "Position", width: 12, format: "position" },
];

const metricCells = (row: {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}): Cell[] => [row.clicks, row.impressions, row.ctr, row.position];

const showing = (report: GscReport | null) =>
  Boolean(
    report &&
      (report.status === "ready" || report.status === "stale") &&
      report.byDate.length,
  );

function summarySheet(data: DashboardData): ReportSheet {
  const blocks: Block[] = [
    {
      kind: "note",
      text: `Generated ${formatIst(data.generatedAt)}. Search Console dates are Pacific Time. Times recorded by this dashboard are IST.`,
    },
    {
      kind: "note",
      text: "Query, country, device, and page tables are the top rows Google returned. Adding them up will not equal the property totals.",
    },
    {
      kind: "note",
      text: "Page checks, live files, and outreach describe the site as it is. They do not follow the Search Console date range.",
    },
  ];

  const gsc = data.gsc;
  if (data.sections.searchConsole || data.sections.topPages) {
    const rows: Cell[][] = [
      ["Property", gsc?.property || "—"],
      ["Search type", gsc ? SEARCH_TYPE_LABELS[gsc.searchType] : "—"],
      [
        "Dates requested",
        gsc ? `${gsc.requestedStart} to ${gsc.requestedEnd}` : "—",
      ],
      ["Final data through (Pacific Time)", gsc?.finalThrough || "—"],
      ["Last fetched", formatIst(gsc?.fetchedAt)],
      ["Status", gsc?.message || gsc?.status || "—"],
    ];
    blocks.push({
      kind: "table",
      title: "Search Console",
      columns: [
        { header: "Field", width: 36 },
        { header: "Value", width: 72 },
      ],
      rows,
    });
  } else {
    blocks.push({
      kind: "note",
      text: "Search performance and top pages are turned off.",
    });
  }

  return { name: "Summary", blocks };
}

function performanceSheets(data: DashboardData): ReportSheet[] {
  const gsc = data.gsc;
  if (!data.sections.searchConsole || !gsc || !showing(gsc)) return [];
  const sheets: ReportSheet[] = [];

  const daily: Block[] = [];
  if (gsc.message) daily.push({ kind: "note", text: gsc.message });
  if (gsc.totals) {
    daily.push({
      kind: "table",
      title: "Totals",
      columns: METRIC_COLUMNS,
      rows: [metricCells(gsc.totals)],
    });
  }
  daily.push({
    kind: "bars",
    title: "Clicks by day",
    rows: gsc.byDate.slice(-42).map((point) => ({
      label: point.date.slice(5),
      value: point.clicks,
      display: formatInt(point.clicks),
    })),
  });
  daily.push({
    kind: "table",
    title: "Daily",
    columns: [
      { header: "Date (Pacific Time)", width: 22 },
      ...METRIC_COLUMNS,
    ],
    rows: gsc.byDate.map((point) => [
      point.date,
      point.clicks,
      point.impressions,
      point.ctr,
      point.position,
    ]),
  });
  sheets.push({ name: "Daily performance", blocks: daily });

  sheets.push({
    name: "Queries",
    blocks: [
      {
        kind: "note",
        text:
          gsc.dimensionNotes.queries ||
          "Top phrases Google returned. They do not add up to the property totals.",
      },
      {
        kind: "table",
        columns: [{ header: "Query", width: 42 }, ...METRIC_COLUMNS],
        rows: gsc.queries.map((row) => [row.label, ...metricCells(row)]),
      },
    ],
  });

  sheets.push({
    name: "Countries",
    blocks: [
      {
        kind: "note",
        text: gsc.dimensionNotes.countries || "Impressions grouped by country.",
      },
      {
        kind: "bars",
        title: "Impressions by country",
        rows: gsc.countries.slice(0, 12).map((row) => ({
          label: countryLabel(row.label),
          value: row.impressions,
          display: formatInt(row.impressions),
        })),
      },
      {
        kind: "table",
        columns: [{ header: "Country", width: 32 }, ...METRIC_COLUMNS],
        rows: gsc.countries.map((row) => [
          countryLabel(row.label),
          ...metricCells(row),
        ]),
      },
    ],
  });

  const deviceImpressions = gsc.devices.reduce(
    (sum, row) => sum + row.impressions,
    0,
  );
  sheets.push({
    name: "Devices",
    blocks: [
      {
        kind: "note",
        text: gsc.dimensionNotes.devices || "Desktop, mobile, and tablet.",
      },
      {
        kind: "bars",
        title: "Share of impressions",
        rows: gsc.devices.map((row) => ({
          label: deviceName(row.label),
          value: row.impressions,
          display: formatShare(impressionShare(row.impressions, deviceImpressions)),
        })),
      },
      {
        kind: "table",
        columns: [
          { header: "Device", width: 18 },
          ...METRIC_COLUMNS,
          { header: "Share of impressions", width: 22 },
        ],
        rows: gsc.devices.map((row) => [
          deviceName(row.label),
          ...metricCells(row),
          formatShare(impressionShare(row.impressions, deviceImpressions)),
        ]),
      },
    ],
  });

  const sitemapBlocks: Block[] = [];
  if (gsc.sitemapError) sitemapBlocks.push({ kind: "note", text: gsc.sitemapError });
  const errorCount = gsc.sitemaps.reduce((sum, row) => sum + row.errors, 0);
  if (errorCount > 0) {
    sitemapBlocks.push({
      kind: "note",
      text: `${formatInt(errorCount)} sitemap error${errorCount === 1 ? "" : "s"} reported by Google.`,
    });
  }
  if (!gsc.sitemaps.length && !gsc.sitemapError) {
    sitemapBlocks.push({
      kind: "note",
      text: "Google has no sitemaps on record for this property.",
    });
  }
  sitemapBlocks.push({
    kind: "table",
    columns: [
      { header: "Path", width: 54 },
      { header: "Last downloaded", width: 22 },
      { header: "Errors", width: 12, format: "int" },
      { header: "Warnings", width: 12, format: "int" },
      { header: "Pending", width: 12 },
    ],
    rows: gsc.sitemaps.map((row) => [
      row.path,
      row.lastDownloaded ? row.lastDownloaded.slice(0, 10) : "—",
      row.errors,
      row.warnings,
      row.pending ? "Yes" : "No",
    ]),
  });
  sheets.push({ name: "Sitemaps", blocks: sitemapBlocks });
  return sheets;
}

function topPagesSheet(data: DashboardData): ReportSheet | null {
  const gsc = data.gsc;
  if (!data.sections.topPages || !gsc) return null;
  if (!showing(gsc)) {
    return {
      name: "Top pages",
      blocks: [
        {
          kind: "note",
          text: gsc.message || "No page performance is available for this range.",
        },
      ],
    };
  }
  return {
    name: "Top pages",
    blocks: [
      {
        kind: "note",
        text:
          gsc.dimensionNotes.pages ||
          `Pages inside the top ${gsc.pageRowLimit} addresses Google returned. They do not add up to the property totals.`,
      },
      {
        kind: "table",
        columns: [{ header: "Page", width: 54 }, ...METRIC_COLUMNS],
        rows: gsc.topPages.map((row) => [row.label, ...metricCells(row)]),
      },
    ],
  };
}

function pageSeoSheet(data: DashboardData): ReportSheet | null {
  if (!data.sections.pageSeo) return null;
  const snapshot = data.pageSeo;
  if (!snapshot) {
    return {
      name: "Page SEO",
      blocks: [{ kind: "note", text: "Pages have not been checked yet." }],
    };
  }
  const blocks: Block[] = [
    {
      kind: "note",
      text: `Checked ${formatIst(snapshot.checkedAt)}. ${formatInt(snapshot.checked)} page${snapshot.checked === 1 ? "" : "s"} from the live sitemap.`,
    },
  ];
  if (snapshot.error) blocks.push({ kind: "note", text: snapshot.error });
  if (!snapshot.rows.length && !snapshot.error) {
    blocks.push({
      kind: "note",
      text: "Every checked page has the details a search result is expected to carry.",
    });
  }
  blocks.push({
    kind: "table",
    columns: [
      { header: "Page", width: 42 },
      { header: "Title", width: 36 },
      { header: "Notes", width: 64 },
    ],
    rows: snapshot.rows.map((row) => [
      row.url,
      row.title || "—",
      row.issues.map((issue) => issue.note).join(" "),
    ]),
  });
  return { name: "Page SEO", blocks };
}

function filesSheet(data: DashboardData): ReportSheet | null {
  if (!data.sections.files) return null;
  const files = data.files;
  if (!files) {
    return {
      name: "Live files",
      blocks: [{ kind: "note", text: "Live files have not been checked yet." }],
    };
  }
  return {
    name: "Live files",
    blocks: [
      { kind: "note", text: `Checked ${formatIst(files.checkedAt)}.` },
      {
        kind: "table",
        columns: [
          { header: "File", width: 18 },
          { header: "State", width: 16 },
          { header: "Detail", width: 64 },
          { header: "Address", width: 42 },
        ],
        rows: files.results.map((file) => [
          file.path,
          FILE_STATE_LABELS[file.state],
          file.detail,
          file.url,
        ]),
      },
    ],
  };
}

function outreachSheet(data: DashboardData): ReportSheet | null {
  if (!data.sections.outreach) return null;
  const outreach = data.outreach;
  if (!outreach) {
    return {
      name: "Outreach",
      blocks: [{ kind: "note", text: "Outreach is turned on but could not be read." }],
    };
  }
  return {
    name: "Outreach",
    blocks: [
      {
        kind: "note",
        text: `${formatInt(outreach.total)} entr${outreach.total === 1 ? "y" : "ies"} in the log. The table is the latest set, written by the team.`,
      },
      {
        kind: "table",
        columns: [
          { header: "Date", width: 14 },
          { header: "Platform", width: 24 },
          { header: "Page", width: 18 },
          { header: "Title", width: 28 },
          { header: "Outside post", width: 42 },
          { header: "Notes", width: 36 },
        ],
        rows: outreach.rows.map((row) => [
          row.date || "—",
          row.platformLabel,
          row.pageLabel || "—",
          row.shortTitle || "—",
          row.postedUrl,
          row.notes || "",
        ]),
      },
    ],
  };
}

export function reportSheets(data: DashboardData): ReportSheet[] {
  return [
    summarySheet(data),
    ...performanceSheets(data),
    topPagesSheet(data),
    pageSeoSheet(data),
    filesSheet(data),
    outreachSheet(data),
  ].filter((sheet): sheet is ReportSheet => Boolean(sheet));
}

const GREEN = "FF0E4A32";
const CREAM = "FFF7F3EA";
const WHITE = "FFFFFFFF";
const INK = "FF1C2A22";
const BAND_FILL = {
  top: "FFE8F2EC",
  strong: "FFECFDF3",
  mid: "FFFFFAEB",
  low: "FFFEF3F2",
} as const;
const BAND_FONT = {
  top: "FF0E4A32",
  strong: "FF067647",
  mid: "FFB54708",
  low: "FFB42318",
} as const;
const INDIAN = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;#,##0';

export async function buildXlsx(data: DashboardData) {
  const imported = await import("exceljs");
  const ExcelJS = imported.default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Madhavam";
  workbook.created = new Date(data.generatedAt);

  for (const sheet of reportSheets(data)) {
    const ws = workbook.addWorksheet(sheet.name.slice(0, 31));
    let rowIndex = 1;
    let froze = false;
    for (const block of sheet.blocks) {
      if (block.kind === "bars") continue;
      if (block.kind === "note") {
        const cell = ws.getRow(rowIndex).getCell(1);
        cell.value = block.text;
        cell.font = { color: { argb: INK }, italic: true };
        cell.alignment = { wrapText: true, vertical: "top" };
        ws.mergeCells(rowIndex, 1, rowIndex, 6);
        ws.getRow(rowIndex).height = 32;
        rowIndex += 1;
        continue;
      }
      if (block.title) {
        const title = ws.getRow(rowIndex).getCell(1);
        title.value = block.title;
        title.font = { bold: true, size: 14, color: { argb: GREEN } };
        rowIndex += 1;
      }
      const header = ws.getRow(rowIndex);
      block.columns.forEach((column, index) => {
        const cell = header.getCell(index + 1);
        cell.value = column.header;
        cell.font = { bold: true, color: { argb: WHITE }, name: "Calibri" };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: GREEN },
        };
        cell.alignment = { vertical: "middle" };
        const existing = ws.getColumn(index + 1).width || 0;
        ws.getColumn(index + 1).width = Math.max(existing, column.width);
      });
      header.height = 22;
      if (!froze) {
        ws.views = [{ state: "frozen", ySplit: rowIndex }];
        froze = true;
      }
      block.rows.forEach((row, offset) => {
        const excelRow = ws.getRow(rowIndex + 1 + offset);
        block.columns.forEach((column, index) => {
          const cell = excelRow.getCell(index + 1);
          const value = row[index];
          cell.value = value == null || value === "" ? null : value;
          cell.alignment = { vertical: "top", wrapText: column.format == null };
          const stripe = offset % 2 === 1;
          if (stripe) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: CREAM },
            };
          }
          if (column.format === "int" && typeof value === "number") {
            cell.numFmt = INDIAN;
          }
          if (column.format === "ctr" && typeof value === "number") {
            cell.numFmt = "0.0%";
          }
          if (column.format === "position" && typeof value === "number") {
            cell.numFmt = "0.0";
            const band = positionBand(value);
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: BAND_FILL[band] },
            };
            cell.font = { color: { argb: BAND_FONT[band] }, bold: true };
          }
        });
      });
      rowIndex += block.rows.length + 2;
    }
    if (rowIndex === 1) {
      ws.getCell("A1").value = "Nothing to show.";
    }
  }

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw);
}

const PDF_GREEN = { r: 14 / 255, g: 74 / 255, b: 50 / 255 };
const PDF_GOLD = { r: 198 / 255, g: 163 / 255, b: 90 / 255 };
const PDF_CREAM = { r: 247 / 255, g: 243 / 255, b: 234 / 255 };
const PDF_INK = { r: 28 / 255, g: 42 / 255, b: 34 / 255 };
const PDF_TEAL = { r: 15 / 255, g: 118 / 255, b: 110 / 255 };
const PDF_BURGUNDY = { r: 139 / 255, g: 30 / 255, b: 30 / 255 };
const PDF_NAVY = { r: 31 / 255, g: 58 / 255, b: 95 / 255 };

function pdfSafe(value: string) {
  return value
    .replace(/\u2014|\u2013/g, "-")
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/[^\u0020-\u00ff]/g, "?");
}

export async function buildPdf(data: DashboardData) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("Madhavam SEO report");
  doc.setCreator("Madhavam");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(PDF_GREEN.r, PDF_GREEN.g, PDF_GREEN.b);
  const gold = rgb(PDF_GOLD.r, PDF_GOLD.g, PDF_GOLD.b);
  const cream = rgb(PDF_CREAM.r, PDF_CREAM.g, PDF_CREAM.b);
  const ink = rgb(PDF_INK.r, PDF_INK.g, PDF_INK.b);
  const white = rgb(1, 1, 1);
  const barColors = [
    green,
    gold,
    rgb(PDF_TEAL.r, PDF_TEAL.g, PDF_TEAL.b),
    rgb(PDF_BURGUNDY.r, PDF_BURGUNDY.g, PDF_BURGUNDY.b),
    rgb(PDF_NAVY.r, PDF_NAVY.g, PDF_NAVY.b),
  ];

  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight;

  const header = () => {
    page.drawRectangle({
      x: 0,
      y: pageHeight - 36,
      width: pageWidth,
      height: 36,
      color: green,
    });
    page.drawRectangle({
      x: 0,
      y: pageHeight - 40,
      height: 4,
      width: pageWidth,
      color: gold,
    });
    page.drawText("Madhavam  ·  SEO report", {
      x: margin,
      y: pageHeight - 24,
      size: 12,
      font: bold,
      color: white,
    });
    y = pageHeight - 58;
  };

  const addPage = () => {
    page = doc.addPage([pageWidth, pageHeight]);
    header();
  };

  const ensure = (height: number) => {
    if (y - height < margin) addPage();
  };

  const wrap = (text: string, size: number, maxWidth: number, useBold = false) => {
    const face = useBold ? bold : font;
    const words = pdfSafe(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (face.widthOfTextAtSize(next, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  };

  const drawNote = (text: string) => {
    const lines = wrap(text, 9, contentWidth);
    ensure(lines.length * 12 + 8);
    for (const line of lines) {
      page.drawText(line, { x: margin, y: y - 10, size: 9, font, color: ink });
      y -= 12;
    }
    y -= 6;
  };

  const cellText = (value: Cell, format?: ColumnFormat) => {
    if (value == null || value === "") return "—";
    if (typeof value === "number") {
      if (format === "int") return formatInt(value);
      if (format === "ctr") return formatCtr(value);
      if (format === "position") return formatPosition(value);
      return formatInt(value);
    }
    return value;
  };

  header();

  for (const sheet of reportSheets(data)) {
    ensure(28);
    page.drawText(pdfSafe(sheet.name), {
      x: margin,
      y: y - 16,
      size: 16,
      font: bold,
      color: green,
    });
    y -= 24;
    page.drawRectangle({
      x: margin,
      y: y,
      width: 72,
      height: 3,
      color: gold,
    });
    y -= 14;

    for (const block of sheet.blocks) {
      if (block.kind === "note") {
        drawNote(block.text);
        continue;
      }
      if (block.kind === "bars") {
        if (!block.rows.length) continue;
        ensure(18);
        page.drawText(pdfSafe(block.title), {
          x: margin,
          y: y - 12,
          size: 11,
          font: bold,
          color: ink,
        });
        y -= 20;
        const max = Math.max(...block.rows.map((row) => row.value), 1);
        for (const [index, row] of block.rows.entries()) {
          ensure(16);
          const label = pdfSafe(row.label).slice(0, 28);
          page.drawText(label, {
            x: margin,
            y: y - 9,
            size: 8,
            font,
            color: ink,
          });
          const barX = margin + 120;
          const barMax = contentWidth - 180;
          page.drawRectangle({
            x: barX,
            y: y - 10,
            width: Math.max(2, (row.value / max) * barMax),
            height: 8,
            color: barColors[index % barColors.length],
          });
          page.drawText(pdfSafe(row.display), {
            x: barX + barMax + 8,
            y: y - 9,
            size: 8,
            font,
            color: ink,
          });
          y -= 14;
        }
        y -= 6;
        continue;
      }

      if (block.title) {
        ensure(16);
        page.drawText(pdfSafe(block.title), {
          x: margin,
          y: y - 11,
          size: 11,
          font: bold,
          color: ink,
        });
        y -= 16;
      }
      if (!block.columns.length) continue;
      const widthSum = block.columns.reduce((sum, column) => sum + column.width, 0);
      const widths = block.columns.map(
        (column) => (column.width / widthSum) * contentWidth,
      );
      const drawRow = (values: string[], isHeader: boolean, stripe: boolean) => {
        const lines = values.map((value, index) =>
          wrap(value, 8, widths[index] - 8, isHeader),
        );
        const lineCount = Math.max(...lines.map((line) => line.length), 1);
        const height = lineCount * 10 + 8;
        ensure(height);
        page.drawRectangle({
          x: margin,
          y: y - height,
          width: contentWidth,
          height,
          color: isHeader ? green : stripe ? cream : white,
        });
        let x = margin;
        lines.forEach((cellLines, index) => {
          cellLines.forEach((line, lineIndex) => {
            page.drawText(line, {
              x: x + 4,
              y: y - 12 - lineIndex * 10,
              size: 8,
              font: isHeader ? bold : font,
              color: isHeader ? white : ink,
            });
          });
          x += widths[index];
        });
        y -= height;
      };
      drawRow(
        block.columns.map((column) => column.header),
        true,
        false,
      );
      block.rows.forEach((row, index) => {
        drawRow(
          block.columns.map((column, columnIndex) =>
            cellText(row[columnIndex] ?? null, column.format),
          ),
          false,
          index % 2 === 1,
        );
      });
      y -= 12;
    }
    y -= 8;
  }

  return Buffer.from(await doc.save());
}
