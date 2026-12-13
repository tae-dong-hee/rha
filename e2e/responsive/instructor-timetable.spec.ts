import { expect, test } from "@playwright/test";

test("강사 목록에서 선택한 강사의 수업만 시간표와 목록에 표시한다", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-09T01:00:00Z"));
  const instructors = ["김하늘", "이봄"].map((name, index) => ({
    id: 41 + index,
    name,
    role: "INSTRUCTOR",
    status: "ACTIVE",
    email: `teacher${index}@example.invalid`,
    phoneNumber: "01000000000",
    birthDate: "1990-01-01",
    createdAt: "2026-01-01T00:00:00Z",
  }));
  const lessons = instructors.map((instructor, index) => ({
    id: 501 + index,
    instructor,
    title: ["리포머 기초", "체어 그룹"][index],
    lessonType: { id: 1, name: "그룹", code: "GROUP" },
    room: { id: 1, name: "A룸" },
    startAt: "2026-12-09T02:00:00Z",
    endAt: "2026-12-09T02:50:00Z",
    status: "PUBLISHED",
    capacity: 6,
    reservedCount: 0,
  }));
  lessons.push({
    ...lessons[0],
    id: 503,
    title: "저녁 스트레칭",
    startAt: "2026-12-13T11:00:00Z",
    endAt: "2026-12-13T11:50:00Z",
  });
  const paged = (content: unknown[]) => ({
    content,
    pageInfo: {
      page: 1,
      size: 100,
      totalPages: 1,
      totalElements: content.length,
    },
  });
  const requests: URL[] = [];
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(4);
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "test-session" },
      "members/me": { id: 1, role: "ADMIN", name: "관리자" },
      "notifications/unread-count": { unreadCount: 0 },
      members: paged(instructors),
      "members/41": instructors[0],
      "members/42": instructors[1],
      "members/42/availability": { slots: [] },
      "members/42/permissions": { permissions: [] },
      permissions: { permissions: [] },
      // 다른 강사의 같은 시간 수업이 응답에 섞여도 화면에는 표시하지 않는다.
      lessons: paged(lessons),
    };
    if (path === "lessons") requests.push(url);
    await route.fulfill({ json: data[path] ?? paged([]) });
  });

  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  if (!(await button("강사 관리").isVisible()))
    await button("메뉴 열기").click();
  await button("강사 관리").click();
  await button("강사 목록").click();
  const directory = page.locator(".instructor-directory");
  await expect(directory).toBeVisible();
  requests.length = 0;
  await button("김하늘 강사 시간표 보기").click();
  await expect(page.getByText("김하늘 강사 시간표")).toBeVisible();
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const week = page.getByRole("region", { name: "주간 수업 시간표" });
  await expect(tab("시간표")).toHaveAttribute("aria-selected", "true");
  await expect(week.locator(".timetable-day")).toHaveCount(7);
  await expect(week.getByText("체어 그룹")).toHaveCount(0);
  await expect(week.locator(".timetable-slot")).toHaveCount(0);
  await expect(week.getByText("리포머 기초")).toBeVisible();
  expect(
    await week.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await week.getByText("리포머 기초").click({ timeout: 5000 });
  await expect(page.getByRole("dialog")).toContainText("리포머 기초");
  await page.keyboard.press("Escape");
  await week
    .getByRole("button", { name: /저녁 스트레칭/ })
    .click({ timeout: 5000 });
  await expect(page.getByRole("dialog")).toContainText("20:00");
  await page.keyboard.press("Escape");
  await button("다음 주").click();
  await expect(page.getByRole("heading", { name: /12월 14일/ })).toBeVisible();
  await expect(week.locator(".timetable-event")).toHaveCount(0);
  await tab("목록").click();
  await expect(page.getByRole("heading", { name: /12월 14일/ })).toBeVisible();
  await button("이전 주").click();
  await expect(page.getByText("리포머 기초")).toBeVisible();
  await tab("주간").click();
  const day = button("2026-12-09 수요일 수업 1개");
  await expect(day).toBeVisible();
  await expect(page.locator(".lesson-view-header")).toBeInViewport();
  await expect(button("시간표 편집")).toHaveCount(0);
  await day.click();
  const dialog = page.getByRole("dialog");
  const focusedDay = page.getByRole("region", { name: "일간 수업 카드" });
  await expect(focusedDay.getByText("리포머 기초", { exact: true })).toBeVisible();
  await expect(focusedDay.getByText("체어 그룹", { exact: true })).toHaveCount(0);
  await button("주간으로 돌아가기").click();
  await button("다음 주").click();
  await expect(button("2026-12-16 수요일 수업 0개")).toBeDisabled();
  await button("이번주").click();
  await button("조회 설정").click();
  await expect(dialog.getByText("전체 룸")).toBeVisible();
  await expect(dialog.locator("#timetable-instructor")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await tab("일간").click();
  await expect(focusedDay.getByText("리포머 기초", { exact: true })).toBeVisible();
  await expect(focusedDay.getByText("체어 그룹", { exact: true })).toHaveCount(0);
  await button("예약 명단 보기").click();
  await expect(page.getByText("리포머 기초")).toBeVisible();
  await expect(page.getByText("체어 그룹")).toHaveCount(0);
  await page.getByRole("tab", { name: "목록" }).click();
  await expect(page.getByText("리포머 기초")).toBeVisible();
  await expect(page.getByText("체어 그룹")).toHaveCount(0);
  await page
    .locator(".studio-list-table tbody tr")
    .first()
    .click({ timeout: 5000 });
  await expect(button("수업 상세 보기")).toBeVisible();
  if (await dialog.isVisible()) await page.keyboard.press("Escape");
  expect(requests.length).toBeGreaterThanOrEqual(3);
  expect(
    requests.every((url) => url.searchParams.get("instructorId") === "41"),
  ).toBe(true);
  await button("강사 목록으로").click();
  await directory.getByRole("row").filter({ hasText: "이봄" }).press("Enter");
  await expect(page.getByText("이봄 강사 시간표")).toBeVisible();
  await expect(week.getByText("체어 그룹")).toBeVisible();
  await expect(week.getByText("리포머 기초")).toHaveCount(0);
  await tab("주간").click();
  await day.click();
  await expect(focusedDay.getByText("체어 그룹", { exact: true })).toBeVisible();
  await expect(focusedDay.getByText("리포머 기초", { exact: true })).toHaveCount(0);
  expect(requests.at(-1)?.searchParams.get("instructorId")).toBe("42");
  await button("주간으로 돌아가기").click();
  await button("강사 상세").click();
  await expect(
    page.getByRole("heading", { name: "이봄 강사 상세" }),
  ).toBeVisible();
});
