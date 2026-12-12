import { expect, test, type Locator } from "@playwright/test";

async function checkWidth(scope: Locator) {
  await expect
    .poll(() =>
      scope.evaluate((root) => {
        const selectors =
          ".workspace-body, .menu-dialog-content, .table-container, td, button:not([role=checkbox]), .weekly-hours-range";
        return [...root.querySelectorAll<HTMLElement>(selectors)]
          .filter(
            (node) =>
              node.clientWidth && node.scrollWidth > node.clientWidth + 1,
          )
          .map((node) => [
            node.tagName,
            node.textContent?.slice(0, 30),
            node.scrollWidth - node.clientWidth,
          ]);
      }),
    )
    .toEqual([]);
}

test("스튜디오 설정에서 긴 이름과 룸 관리 버튼이 화면 안에 표시된다", async ({
  page,
}) => {
  const room = { id: 1, name: "리포머스튜디오".repeat(7), capacity: 12 };
  const type = {
    id: 2,
    name: "개인 레슨",
    capacity: 1,
    code: "PRIVATE_LEVEL_ONE",
    active: true,
  };
  const product = {
    id: 3,
    name: "필라테스".repeat(20),
    description: "상품 설명".repeat(90),
    price: 1200000,
    totalCount: 20,
    validityDays: 120,
  };
  const lesson = {
    id: 4,
    title: "오후 기구 필라테스",
    room,
    lessonType: type,
    instructor: { id: 5, name: "김강사" },
    startAt: "2026-12-13T05:00:00Z",
    endAt: "2026-12-13T06:00:00Z",
    status: "PUBLISHED",
  };
  await page.clock.setFixedTime(new Date("2026-12-12T01:00:00Z"));
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(4);
    const resources: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, role: "ADMIN", name: "관리자" },
      "notifications/unread-count": { unreadCount: 0 },
      "rooms/1": room,
      "reservation-policy": {
        cancelDeadlineHours: 24,
        allowUnpaidReservation: true,
      },
      "business-hours": {
        businessHours: ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map(
          (dayOfWeek) => ({
            dayOfWeek,
            closed: dayOfWeek === "SUN",
            openTime: "09:00",
            closeTime: "21:00",
          }),
        ),
      },
    };
    const lists: Record<string, unknown[]> = {
      rooms: [room],
      "pass-products": [product],
      "lesson-types": [type],
      lessons: [
        lesson,
        { ...lesson, id: 6, title: "취소된 수업", status: "CANCELED" },
      ],
    };
    const content = lists[path] ?? [];
    await route.fulfill({
      json: resources[path] ?? {
        content,
        pageInfo: {
          page: 1,
          size: 10,
          totalPages: 1,
          totalElements: content.length,
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const group = page
    .getByRole("navigation")
    .getByRole("button", { name: "스튜디오 설정", exact: true });
  if (!(await group.isVisible()))
    await page.getByRole("button", { name: "메뉴 열기" }).click();
  await group.click();
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("운영 기본 설정");
  const studio = page.locator(".studio-page");
  await expect(studio.getByText("6일 영업 1일 휴무")).toBeVisible();
  await studio.getByText("여러 요일에 같은 시간 적용").click();
  await page.evaluate(() => document.fonts.ready);
  await checkWidth(studio);
  for (const name of ["이용권 상품", "수업 유형", "룸"]) {
    await click(name + " 관리");
    await expect(
      studio.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(studio.locator("tbody").first()).toBeVisible();
    if (name === "이용권 상품") {
      const price = studio.getByText("1,200,000원");
      await expect(price).toBeVisible();
      expect(
        await price.evaluate((cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getClientRects().length;
        }),
      ).toBe(1);
    } else {
      await expect(studio.getByText(lesson.title)).toBeVisible();
      await expect(studio.getByText("취소된 수업")).toHaveCount(0);
    }
    await checkWidth(studio);
    if (name !== "룸") await click("스튜디오 설정으로");
  }
  await click("상세 및 사용 예정 수업");
  const dialog = page.getByRole("dialog", { name: "룸 상세" });
  await expect(dialog.getByText(lesson.title)).toBeVisible();
  await checkWidth(dialog);
  await click("닫기");
  await expect(dialog).toBeHidden();
});
