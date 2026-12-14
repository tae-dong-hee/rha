import { expect, test, type Page } from "@playwright/test";

async function openReport(page: Page, label: string) {
  const menu = page.getByRole("navigation");
  const open = page.getByRole("button", { name: "메뉴 열기" });
  if (await open.isVisible()) await open.click();
  const target = menu.getByRole("button", { name: label, exact: true }).first();
  if (!(await target.isVisible()))
    await menu
      .getByRole("button", { name: /통계 및 정산/ })
      .first()
      .click();
  await target.click();
}

test("엑셀 매출의 연도별 비교와 월별 조회, 운영 통계에서 확인 필요 회원 열기", async ({
  page,
}) => {
  const months = [
    {
      sourceMonth: "2026-02",
      rowCount: 2,
      paymentTotal: 400000,
      refundTotal: 0,
      receivablePaymentTotal: 20000,
    },
    {
      sourceMonth: "2025-11",
      rowCount: 1,
      paymentTotal: 0,
      refundTotal: -50000,
      receivablePaymentTotal: 0,
    },
    {
      sourceMonth: "2025-10",
      rowCount: 1,
      paymentTotal: 100000,
      refundTotal: 0,
      receivablePaymentTotal: 0,
    },
  ];
  const requested: (string | null)[] = [];
  const empty = {
    content: [],
    pageInfo: { page: 1, totalPages: 0, size: 25, totalElements: 0 },
  };
  const fixtures: Record<string, unknown> = {
    "auth/refresh": { accessToken: "fixture" },
    "members/me": { id: 1, name: "관리자", role: "ADMIN" },
    "notifications/unread-count": { unreadCount: 0 },
    "historical-sales/summary": { months },
  };
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(4);
    if (path === "historical-sales") {
      requested.push(url.searchParams.get("sourceMonth"));
      return route.fulfill({
        json: {
          content: [
            {
              id: 1,
              memberId: 1,
              name: "예시회원",
              phone: "01000000000",
              product: "그룹 레슨",
              paidAt: "2025-11-01T00:00:00Z",
              sourceMonth: "2025-11",
              sourceRow: 2,
              saleNumber: 1,
              method: "카드",
              status: "환불",
              category: "환불",
              paymentAmount: null,
              refundAmount: -50000,
            },
          ],
          pageInfo: { ...empty.pageInfo, totalPages: 1, totalElements: 1 },
          paymentTotal: 0,
          refundTotal: -50000,
        },
      });
    }
    if (path === "member-directory") {
      return route.fulfill({
        json: {
          counts: { CURRENT: 2, ENDED: 1, UNKNOWN: 1 },
          content:
            url.searchParams.get("group") === "UNKNOWN"
              ? [
                  {
                    id: -1,
                    historicalId: 1,
                    memberId: null,
                    name: "예시회원",
                    phone: "01000000000",
                    email: null,
                    saleCount: 2,
                    remainingCount: null,
                    endDate: null,
                  },
                ]
              : [],
          pageInfo: { ...empty.pageInfo, totalPages: 1, totalElements: 1 },
        },
      });
    }
    return route.fulfill({ json: fixtures[path] ?? empty });
  });
  await page.goto("/");
  const btn = (name: RegExp | string) => page.getByRole("button", { name });
  await expect(btn(/계정 메뉴/)).toBeVisible();
  await openReport(page, "매출 통계");
  await expect(page.getByText("450,000원", { exact: true })).toBeVisible();
  await expect(page.getByText("매출 합계", { exact: true })).toBeVisible();
  await expect(page.getByText("전년 대비 차액", { exact: true })).toBeVisible();
  const toggle = btn("집계 기준");
  if (await toggle.isVisible()) {
    await toggle.click();
    await expect(page.getByText(/‘미수금’ 분류 20,000원/)).toBeVisible();
    await btn("접기").click();
  }
  await expect(
    page.getByRole("group", { name: "월별 매출 추이와 판매내역" }),
  ).toBeVisible();
  await expect(btn(/2025년.*50,000원/)).toBeVisible();
  await expect(btn(/2026년/).locator(".sales-difference")).toHaveText(
    "+350,000원",
  );
  await expect(btn(/2025년/).locator(".sales-difference")).toHaveText("—");
  await btn(/2025년/).click();
  await expect(
    page.getByRole("heading", { name: "2025년 월별 매출" }),
  ).toBeVisible();
  expect(requested).toEqual([]);
  await expect(page.locator(".sales-trend-footer")).toContainText("25,000원");
  await expect(page.locator(".sales-amount")).toHaveCount(2);
  await expect(page.locator(".sales-amount").last()).toBeVisible();
  await expect(page.locator(".sales-readout")).toContainText(
    "전월 대비 -150.0%",
  );
  await btn(/^11월.*-50,000원/).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".sales-readout")).toContainText("100,000원");
  await page.getByRole("tab", { name: "목록", exact: true }).click();
  await expect(btn(/^11월.*-50,000원/)).toBeVisible();
  await page.getByRole("tab", { name: "그래프", exact: true }).click();
  await btn(/^11월.*-50,000원/).click();
  const modal = page.locator(".menu-dialog");
  await expect(modal).toContainText("예시회원");
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.every((value) => value === "2025-11")).toBeTruthy();
  await modal.getByRole("button", { name: "닫기" }).click();
  await expect(btn(/2025년/)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "이용권 결제" }).click();
  await expect(page.getByText("이번 달 매출", { exact: true })).toBeVisible();
  await openReport(page, "운영 통계");
  await expect(page.getByText("전체 회원 4명")).toBeVisible();
  await btn(/확인 필요.*1명/).click();
  await expect(page.getByRole("tab", { name: /확인 필요/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(btn("이용권 입력")).toBeVisible();
  await page.goBack();
  await expect(btn(/현재 회원.*2명/)).toBeVisible();
});
