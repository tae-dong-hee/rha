import assert from "node:assert/strict";
import { test } from "node:test";
import { readSheet } from "read-excel-file/node";
import { writeBalances } from "../src/features/admin/passBalanceWorkbook.ts";

test("이용권 양식을 엑셀로 내보내면 회원번호와 연락처의 앞자리 0이 보존된다", async () => {
  const file = await writeBalances([{ historicalId: 12, name: "봄", phone: "01000000007" }]);
  const rows = await readSheet(Buffer.from(await file.arrayBuffer()), "이용권 입력");

  assert.deepEqual(rows[3], ["회원번호", "이름", "연락처 끝 4자리", "만료일", "남은 횟수"]);
  assert.deepEqual(rows[4], [12, "봄", "0007", null, null]);
});
