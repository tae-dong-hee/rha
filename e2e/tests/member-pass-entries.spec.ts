import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
type Group = "UNKNOWN" | "CURRENT" | "ENDED";
type Balance = {
  saleId: number;
  ended: boolean;
  remainingCount?: number;
  endDate?: string;
};

async function directory(page: Page) {
  const rows = [1, 2].map((id) => ({
    id: -id,
    memberId: null,
    historicalId: id,
    name: id === 1 ? "가회원" : "나회원",
    phone: "01000000000",
    email: null,
    saleCount: 3,
    remainingCount: null as number | null,
    endDate: null as string | null,
    group: "UNKNOWN" as Group,
    entriesConfirmed: false,
    manuallyGrouped: false,
  }));
  const entries = [10, 24, 8].map((totalCount, i) => ({
    saleId: 3 - i,
    product: "레슨 " + totalCount + "회",
    totalCount,
    ended: false,
    paidAt: "2026-10-01T12:00:00Z",
    category: "결제",
    amount: 300000,
    excluded: i === 2,
    status: i === 2 ? "환불" : "판매",
    remainingCount: null,
    endDate: null,
  }));
  const writes: { revision: number; entries: Balance[] }[] = [];
  const moves: { from: Group; to: Group }[] = [];
  const empty = {
    content: [],
    pageInfo: { page: 1, size: 25, totalElements: 0, totalPages: 0 },
  };
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(4);
    if (path === "member-directory") {
      const counts = { UNKNOWN: 0, CURRENT: 0, ENDED: 0 };
      for (const row of rows) counts[row.group]++;
      const content = rows.filter(
        (row) => row.group === url.searchParams.get("group"),
      );
      return route.fulfill({
        json: {
          counts,
          content,
          pageInfo: {
            ...empty.pageInfo,
            totalElements: content.length,
            totalPages: content.length ? 1 : 0,
          },
        },
      });
    }
    if (path.endsWith("/pass-entries")) {
      const row = rows[Number(path.split("/")[1]) - 1];
      if (request.method() === "GET") {
        return route.fulfill({ json: { revision: 0, entries } });
      }
      const data = request.postDataJSON();
      writes.push(data);
      row.entriesConfirmed = true;
      row.remainingCount = data.entries[0].remainingCount ?? 0;
      row.endDate = data.entries[0].endDate ?? null;
      row.group = row.remainingCount ? "CURRENT" : "ENDED";
      return route.fulfill({ json: { group: row.group } });
    }
    if (path === "member-directory/-1/group") {
      const move = request.postDataJSON();
      moves.push(move);
      rows[0].group = move.to;
      rows[0].manuallyGrouped = move.to !== "CURRENT";
      return route.fulfill({ status: 204 });
    }
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, name: "관리자", role: "ADMIN" },
      "notifications/unread-count": { unreadCount: 0 },
    };
    return route.fulfill({ json: data[path] ?? empty });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const menu = page
    .getByRole("navigation")
    .getByRole("button", { name: /회원 관리/ })
    .first();
  if (!(await menu.isVisible())) await button(page, "메뉴 열기").click();
  await menu.click();
  await page.getByRole("tab", { name: /확인 필요/ }).click();
  await button(page, "이용권 입력").first().click();
  return { writes, moves };
}

test("결제별 입력, 이용 종료와 다음 회원 저장 후 양방향 목록 이동", async ({
  page,
  isMobile,
}) => {
  const { writes, moves } = await directory(page);
  const dialog = page.locator(".menu-dialog");
  const count = dialog.getByRole("spinbutton");
  const check = dialog.getByRole("checkbox", { name: "이용 종료" });
  await expect(dialog.locator("section")).toHaveCount(3);
  await expect(dialog).toContainText("합산 제외");
  await expect(count).toHaveCount(2);
  await expect(check).toHaveCount(2);
  await expect(count.first()).toHaveValue("");
  await count.first().fill("11");
  await button(page, "저장").click();
  await expect(dialog).toContainText("10회를 넘을 수 없습니다");
  expect(writes).toHaveLength(0);
  await count.first().fill("3");
  await dialog.locator('[data-slot="date-picker"]').first().click();
  await button(page, "오늘").click();
  await button(page, "저장").click();
  await expect(dialog).toContainText("모두 입력하거나");
  expect(writes).toHaveLength(0);
  await check.last().click();
  await expect(count).toHaveCount(1);
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button(page, "저장하고 다음").click();
  await expect(dialog).toContainText("나회원");
  expect(writes[0]).toEqual({
    revision: 0,
    entries: [
      {
        saleId: 3,
        ended: false,
        remainingCount: 3,
        endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      },
      { saleId: 2, ended: true },
    ],
  });
  await check.first().click();
  await check.last().click();
  await button(page, "저장").click();
  await expect(dialog).toHaveCount(0);
  expect(writes[1].entries).toEqual([
    { saleId: 3, ended: true },
    { saleId: 2, ended: true },
  ]);
  const current = page.getByRole("tab", { name: /현재 회원/ });
  const ended = page.getByRole("tab", { name: /종료 회원/ });
  const row = page
    .locator(".roster-table tbody tr")
    .filter({ hasText: "가회원" });
  await current.click();
  await expect(row).toContainText("3회");
  await button(page, "종료 회원으로 이동").click();
  await button(page, "취소").click();
  expect(moves).toHaveLength(0);
  if (isMobile) await button(page, "종료 회원으로 이동").click();
  else await row.dragTo(ended);
  await button(page, "이동").click();
  await expect(row).toHaveCount(0);
  await ended.click();
  await expect(row).toContainText("직접 분류");
  await expect(row).toContainText("3회");
  if (isMobile)
    await row.getByRole("button", { name: "현재 회원으로 이동" }).click();
  else await row.dragTo(current);
  await button(page, "이동").click();
  await expect(row).toHaveCount(0);
  await current.click();
  await expect(row).toContainText("3회");
  await expect(row).not.toContainText("직접 분류");
  expect(moves).toEqual([
    { from: "CURRENT", to: "ENDED" },
    { from: "ENDED", to: "CURRENT" },
  ]);
  expect(writes).toHaveLength(2);
});
