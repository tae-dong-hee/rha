import ExcelJS from "exceljs";
import { readSheet, type CellValue } from "read-excel-file/browser";
import type { DirectoryMember, HistoricalBalanceImportRow } from "@/api/generated/api";

const headers = ["회원번호", "이름", "연락처 끝 4자리", "만료일", "남은 횟수"];
const sheetName = "이용권 입력";

export async function writeBalances(members: DirectoryMember[]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
  });
  const instructions = [
    "르하 필라테스 | 기존 회원 이용권 확인",
    "확인된 회원의 만료일(예: 2026-12-31)과 남은 횟수(0 이상 정수)를 함께 입력해 주세요.",
    "미확인 회원은 두 칸 모두 비워 두세요. 회원번호, 이름, 연락처 끝 4자리는 그대로 두고 회신해 주세요.",
  ];
  instructions.forEach((value, i) => {
    sheet.mergeCells(i + 1, 1, i + 1, 5);
    sheet.getCell(i + 1, 1).value = value;
    sheet.getRow(i + 1).height = i ? 22 : 32;
  });
  sheet.addRow(headers);
  [14, 23, 20, 27, 24].forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });
  for (const row of [1, 4]) {
    sheet.getRow(row).eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155548" } };
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: row === 1 ? 16 : 11 };
    });
  }
  for (const member of members) {
    const row = sheet.addRow([member.historicalId, member.name, member.phone.slice(-4)]);
    row.getCell(3).numFmt = "@";
    row.getCell(4).numFmt = "yyyy-mm-dd";
    row.getCell(5).numFmt = "0";
    for (const col of [4, 5])
      row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6F5ED" } };
  }
  return new Blob([await book.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const blank = (v: CellValue | null | undefined) =>
  v == null || (typeof v === "string" && !v.trim());
function readDate(v: CellValue | null | undefined) {
  if (v instanceof Date)
    return Number.isFinite(v.getTime()) &&
      v.getUTCHours() === 0 &&
      v.getUTCMinutes() === 0 &&
      v.getUTCSeconds() === 0
      ? v.toISOString().slice(0, 10)
      : null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return null;
  const iso = v.trim(),
    date = new Date(iso + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}
export async function readBalances(buffer: ArrayBuffer) {
  const sheet = await readSheet(buffer, sheetName);
  if (headers.some((h, i) => sheet[3]?.[i] !== h))
    throw Error("내려받은 이용권 입력 양식의 시트 이름과 열 제목을 확인해 주세요.");
  const rows: HistoricalBalanceImportRow[] = [];
  const seen = new Set<number>();
  let skipped = 0;
  sheet.slice(4).forEach(([id, name, suffix, date, count], index) => {
    const rowNumber = index + 5;
    if (blank(date) && blank(count)) {
      if (!blank(id)) skipped++;
      return;
    }
    const problem = (msg: string): never => {
      throw new Error(rowNumber + "행: " + msg);
    };
    if (blank(date) || blank(count)) problem("만료일과 남은 횟수를 모두 입력해 주세요.");
    const endDate = readDate(date);
    if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate))
      return problem("만료일을 날짜 또는 YYYY-MM-DD 형식으로 입력해 주세요.");
    const remainingCount =
      typeof count === "number" || (typeof count === "string" && /^\d+$/.test(count.trim()))
        ? Number(count)
        : NaN;
    if (!Number.isInteger(remainingCount) || remainingCount < 0 || remainingCount > 2147483647)
      problem("남은 횟수는 0 이상의 정수로 입력해 주세요.");
    const historicalId =
      typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id)) ? Number(id) : NaN;
    const phoneSuffix =
      typeof suffix === "number" && Number.isInteger(suffix)
        ? String(suffix).padStart(4, "0")
        : suffix;
    if (
      !Number.isSafeInteger(historicalId) ||
      historicalId < 1 ||
      typeof name !== "string" ||
      !name.trim() ||
      typeof phoneSuffix !== "string" ||
      !/^\d{4}$/.test(phoneSuffix)
    )
      return problem("회원번호, 이름, 연락처를 원래 값으로 유지해 주세요.");
    if (seen.has(historicalId)) problem("같은 회원이 여러 번 입력되었습니다.");
    seen.add(historicalId);
    rows.push({ rowNumber, historicalId, name, phoneSuffix, endDate, remainingCount });
  });
  if (rows.length > 5000) throw Error("한 파일에 작성한 회원은 5,000명까지 반영할 수 있습니다.");
  return { rows, skipped };
}
