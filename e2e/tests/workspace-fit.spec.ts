import { expect, test, type Page } from "@playwright/test";

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"]) {
  test(`${role} 빈 시간표에서 요일별 안내와 목록의 여백이 화면에 맞는다`, async ({
    page,
  }) => {
    await page.route("**/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname.split("/v1/")[1];
      const responses: Record<string, unknown> = {
        "auth/refresh": { accessToken: "layout-test" },
        "members/me": { id: 40, name: "레이아웃 검증", role },
        "notifications/unread-count": { unreadCount: 0 },
      };
      await route.fulfill({
        json: responses[path] ?? {
          content: [],
          pageInfo: { page: 1, size: 25, totalPages: 1, totalElements: 0 },
        },
      });
    });
    await page.goto("/");
    const menu = page.getByRole("navigation").getByRole("button", {
      name: role === "ADMIN" ? /^수업 조회/ : /^수업$/,
    });
    await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
    if (!(await menu.isVisible()))
      await page.getByRole("button", { name: "메뉴 열기" }).click();
    await menu.click();
    await page.getByRole("tab", { name: "일간", exact: true }).click();
    await expect(page.getByText("이날 예정된 수업이 없습니다.", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "목록", exact: true }).click();
    const admin = role === "ADMIN";
    const card = page.locator(admin ? ".admin-table-area .timetable-list-panel" : ".timetable-page > .menu-panel");
    await expect(card).toContainText("이번 주에 표시할 수업이 없습니다");
    for (const [width, height] of [
      [1366, 768],
      [1680, 900],
      [3440, 1440],
      [834, 1112],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      if (admin) {
        await expect(card.getByText("0건", { exact: true })).toBeInViewport();
        await expect(card.getByText("이번 주에 표시할 수업이 없습니다")).toBeInViewport();
        await expect.poll(() => card.evaluate(el => {
          const box = el.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
        })).toBe(true);
        continue;
      }
      await expect
        .poll(
          () =>
            card.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const workspace = el
                .closest(".lesson-workspace")!
                .getBoundingClientRect();
              const title = el
                .querySelector('[data-slot="empty-header"]')!
                .getBoundingClientRect();
              const doc = document.scrollingElement!;
              return (
                Math.abs(box.bottom - workspace.bottom) < 2 &&
                Math.abs(
                  (title.top + title.bottom - box.top - box.bottom) / 2,
                ) < 3 &&
                doc.scrollWidth <= innerWidth + 1 &&
                doc.scrollHeight <= innerHeight + 1
              );
            }),
          { message: `${role} ${width}x${height}` },
        )
        .toBe(true);
    }
  });
}

async function openPopulatedTimetable(page: Page, role: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-06T08:00:00+09:00"));
  const lessons = Array.from({ length: 30 }, (_, index) => ({
    id: index + 1, title: `수업 ${index + 1}`, status: "PUBLISHED",
    startAt: "2026-12-06T01:00:00Z", endAt: "2026-12-06T01:50:00Z",
    instructor: { id: 40, name: "강사" }, room: { id: 1, name: "1호" },
    lessonType: { id: 1, code: "PILATES", name: "기구" }, capacity: 5, reservedCount: 0,
  }));
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.split("/v1/")[1];
    const responses: Record<string, unknown> = {
      "auth/refresh": { accessToken: "layout-test" },
      "members/me": { id: 40, name: "검증", role },
      "notifications/unread-count": { unreadCount: 0 },
    };
    const content = path === "lessons" ? lessons : [];
    await route.fulfill({ json: responses[path] ?? {
      content, pageInfo: { page: 1, size: 100, totalPages: 1, totalElements: content.length },
    } });
  });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", {
    name: role === "ADMIN" ? /^수업 조회/ : /^수업$/,
  }).click();
}

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"]) {
  test(`${role} 작은 화면에서 마지막 수업 전체가 요일과 하단 바 사이에 보인다`, async ({ page }) => {
    await openPopulatedTimetable(page, role);
    await page.getByRole("tab", { name: "일간", exact: true }).click();
    const last = page.locator(role === "ADMIN" ? ".week-cards-lesson" : ".studio-agenda .studio-lesson").last();
    await expect(last).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[320, 568], [390, 844], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await last.evaluate(row => row.scrollIntoView({ block: "end" }));
      await expect(last).toBeInViewport({ ratio: 0.99 });
      const days = page.locator(role === "ADMIN" ? ".week-cards-head" : ".studio-days");
      const header = (await days.boundingBox())!;
      expect((await last.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
    }
  });
}

for (const role of ["MEMBER", "INSTRUCTOR"]) {
  test(`${role} 태블릿과 휴대폰에서 수업 목록 끝까지 탭을 고정한다`, async ({ page }) => {
    await openPopulatedTimetable(page, role);
    const tab = page.getByRole("tab", { name: "목록", exact: true });
    await tab.click();
    const panel = page.locator(".timetable-list-panel");
    const rows = panel.locator('[data-slot="table-container"]');
    await panel.getByRole("button", { name: "다음" }).click();
    await panel.getByRole("button", { name: "다음" }).click();
    const lessons = rows.locator('tbody tr[data-selectable="true"]');
    await expect(rows.locator('th[scope="rowgroup"] time')).toHaveText(["12월 6일 일요일"]);
    await expect(lessons).toHaveCount(10);
    await expect(lessons.first()).toContainText("수업 21");
    await expect(lessons.last()).toContainText("수업 30");
    for (const [width, height] of [[834, 1112], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => panel.evaluate(el =>
        Math.abs(el.getBoundingClientRect().bottom - el.closest(".lesson-workspace")!.getBoundingClientRect().bottom)
      )).toBeLessThan(2);
      const tabTop = (await tab.boundingBox())!.y;
      await rows.evaluate(el => { el.scrollTop = el.scrollHeight; });
      const lastRow = lessons.last();
      await expect(lastRow).toBeInViewport();
      expect(await lastRow.evaluate(el => {
        const row = el.getBoundingClientRect();
        const table = el.closest('[data-slot="table-container"]')!.getBoundingClientRect();
        const x = table.left + 24;
        const y = (Math.max(row.top, table.top) + Math.min(row.bottom, table.bottom)) / 2;
        return el.contains(document.elementFromPoint(x, y));
      })).toBe(true);
      expect((await tab.boundingBox())!.y).toBe(tabTop);
      expect(await panel.evaluate(el => [window.scrollY, el.closest('[role="tabpanel"]')!.scrollTop])).toEqual([0, 0]);
    }
  });
}
