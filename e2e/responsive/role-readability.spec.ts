import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Role } from "../tests/fixtures/auth";

const title = "퇴근 후 어깨와 골반을 위한 리포머 밸런스";
const name = "김서윤알렉산드라";
const lesson = {
  id: 32,
  title,
  instructor: { id: 40, name },
  room: { id: 1, name: "리포머 스튜디오 2호실" },
  lessonType: { id: 1, code: "GROUP", name: "그룹" },
  startAt: "2026-12-06T01:00:00Z",
  endAt: "2026-12-06T01:50:00Z",
  status: "PUBLISHED",
  capacity: 12,
  reservedCount: 11,
};

async function fixture(page: Page, role: Role) {
  await page.clock.setFixedTime(new Date("2026-12-06T08:00:00+09:00"));
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4);
    const notice = {
      id: 1,
      type: "RESERVATION_RESTORED",
      title: "예약이 복원되었습니다",
      message:
        "12월 6일 10:00 " + title + " 예약이 복원되었습니다. 이용권 5회 남음.",
      createdAt: "2026-12-06T00:05:00Z",
      read: true,
    };
    const list =
      path === "lessons" ? [lesson] : path === "notifications" ? [notice] : [];
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "readability-fixture" },
      "members/me": { id: 40, name, role },
      "notifications/unread-count": { unreadCount: 99 },
      "lessons/32": lesson,
    };
    await route.fulfill({
      json: data[path] ?? {
        content: list,
        pageInfo: {
          page: 1,
          size: 100,
          totalElements: list.length,
          totalPages: 1,
        },
      },
    });
  });
}

// Check actual painted text, including wrapped lines, against the available box.
async function textFits(locator: Locator) {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  await expect
    .poll(
      () =>
        locator.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          return [...range.getClientRects()]
            .filter((r) => r.width > 0 && r.height > 0)
            .every(
              (r) =>
                r.left >= Math.max(0, box.left) - 2 &&
                r.right <= Math.min(innerWidth, box.right) + 2 &&
                r.top >= box.top - 2 &&
                r.bottom <= box.bottom + 2,
            );
        }),
      { message: "Text fits: " + (await locator.textContent()) },
    )
    .toBe(true);
}

async function expectStacked(fields: Locator) {
  const boxes = await fields.evaluateAll((elements) =>
    elements.map((el) => el.getBoundingClientRect().toJSON()).filter((box) => box.height > 0),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
}

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"] as const) {
  test(
    role + " 홈, 시간표, 목록과 알림의 긴 글자와 버튼을 읽을 수 있다",
    async ({ page }) => {
      await fixture(page, role);
      await page.goto("/");
      const account = page.getByRole("button", { name: /계정 메뉴/ });
      await expect(account).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await textFits(account);
      const mobile = (page.viewportSize()?.width ?? 0) < 768;
      if (mobile) await expectStacked(page.locator(".home-metric, .dashboard-metric"));
      const homeLesson = page.locator(".studio-home-lessons .studio-lesson").first();
      await textFits(homeLesson.locator(".studio-lesson-copy strong"));
      await textFits(homeLesson.locator(".studio-teacher-name"));
      const withinPage = () =>
        expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(1);
      await withinPage();
      const menu = page
        .getByRole("navigation")
        .getByRole("button", {
          name: role === "ADMIN" ? /^수업 조회/ : /^수업$/,
        });
      if (!(await menu.isVisible()))
        await page.getByRole("button", { name: "메뉴 열기" }).click();
      await menu.click();
      const agenda = page.locator(".studio-agenda");
      const weekdays = agenda.getByRole("group", { name: "요일 선택" }).getByRole("button");
      await expect(weekdays).toHaveCount(7);
      for (const day of await weekdays.all()) await expect(day).toHaveText(/^[월화수목금토일]\s*\d{1,2}$/);
      if (mobile) await expectStacked(agenda.locator(".studio-lesson-location").first().locator(":scope > span"));
      await textFits(agenda.locator(".studio-lesson-copy strong").first());
      await textFits(agenda.locator(".studio-teacher-name").first());
      await withinPage();
      await page.getByRole("tab", { name: "목록", exact: true }).click();
      const first = page.locator(".studio-list-table tbody tr").first();
      await textFits(first.getByText(title, { exact: true }));
      await textFits(first.locator(".studio-teacher-name"));
      if (mobile) await expectStacked(first.locator("td"));
      const stripe = first.locator("td").first();
      expect(await stripe.evaluate((el) => {
        const style = getComputedStyle(el, "::before");
        return style.content !== "none" && parseFloat(style.top) > 0 && parseFloat(style.bottom) > 0;
      })).toBe(true);
      await withinPage();
      await page.getByRole("button", { name: /알림함/ }).click();
      const notice = page.locator(".admin-notification-open").first();
      await textFits(notice.locator("strong"));
      await textFits(notice.locator(".admin-notification-message"));
      if (mobile) {
        const row = page.locator(".notification-inbox-table tbody tr").first();
        await expectStacked(row.locator("td"));
        await expect.poll(() => row.evaluate((element) => {
          const message = element.querySelector(".admin-notification-message")!.getBoundingClientRect();
          return Array.from(element.querySelectorAll("td")).slice(1).every(
            (cell) => cell.getBoundingClientRect().top >= message.bottom - 1,
          );
        })).toBe(true);
      }
      await withinPage();
      await notice.click();
      await expect(page.getByRole("dialog")).toContainText("이용권 5회 남음");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "닫기" })
        .click();
    },
  );
}
