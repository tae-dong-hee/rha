import { expect, test } from "@playwright/test";

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"]) {
  test(`${role} 빈 시간표가 창 크기를 바꿔도 본문 하단까지 표시된다`, async ({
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
    const card = page.locator(".timetable-page > .menu-panel");
    await expect(card).toContainText("이번 주에 표시할 수업이 없습니다");
    for (const [width, height] of [
      [1366, 768],
      [1680, 900],
      [3440, 1440],
      [834, 1112],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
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
