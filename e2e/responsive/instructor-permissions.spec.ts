import { expect, test } from "@playwright/test";

test("관리자는 강사별 권한만 따로 부여하고 회수한다", async ({ page }) => {
  const catalog = [
    { code: "LESSON_READ_PUBLIC", name: "다른 강사 공개 수업 조회", description: "공개된 일정만 볼 수 있습니다. 예약자 명단은 보이지 않습니다." },
    { code: "LESSON_CANCEL:GROUP", name: "그룹 수업 취소", description: "수업 전체 취소" },
    { code: "MEMBER_READ", name: "회원 조회", description: "회원 정보 조회" },
    { code: "LESSON_CREATE:GROUP", name: "그룹 수업 개설", description: "그룹 수업 개설" },
    { code: "LESSON_UPDATE:GROUP", name: "그룹 수업 수정", description: "그룹 수업 수정" },
  ];
  const members = ["김서윤", "박가을", "이하늘"].map((name, i) => ({
    id: i + 41, name, role: "INSTRUCTOR", status: i === 2 ? "RESIGNED" : "ACTIVE",
    email: "instructor-long-address-" + i + "@example.invalid",
    phoneNumber: "01000000000", createdAt: "2026-01-01T01:00:00Z",
  }));
  const grants: Record<number, string[]> = { 41: ["LESSON_CREATE:GROUP"], 42: ["MEMBER_READ"], 43: [] };
  const writes: string[] = [];
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(4);
    const match = /^members\/(\d+)\/permissions$/.exec(path);
    if (request.method() === "PUT") writes.push(path);
    if (match) {
      const memberId = Number(match[1]);
      if (request.method() === "PUT") grants[memberId] = request.postDataJSON().permissions;
      return route.fulfill({ json: { memberId, permissions: grants[memberId] } });
    }
    const list = path === "members" ? members : [];
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, role: "ADMIN", name: "관리자" },
      "notifications/unread-count": { unreadCount: 0 },
      permissions: { permissions: catalog },
    };
    await route.fulfill({ json: data[path] ?? {
      content: list, pageInfo: { page: 1, size: 25, totalPages: 1, totalElements: list.length },
    } });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const nav = page.getByRole("navigation");
  const instructors = nav.getByRole("button", { name: "강사 관리" }).first();
  if (!(await instructors.isVisible())) await page.getByRole("button", { name: "메뉴 열기" }).click();
  await instructors.click();
  await expect(nav.getByRole("button", { name: "부재 관리" })).toHaveCount(0);
  await nav.getByRole("button", { name: "강사 목록" }).first().click();
  const list = page.locator(".table-container:has(.instructor-directory)");
  await expect(list).toBeVisible();
  await expect.poll(() => list.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const open = (name: string) => page.getByRole("button", { name: name + " 권한 설정" }).click();
  const dialog = page.getByRole("dialog");
  const other = dialog.getByRole("checkbox", { name: "다른 강사 공개 수업 조회" });
  const cancel = dialog.getByRole("checkbox", { name: "그룹 수업 취소" });
  const read = dialog.getByRole("checkbox", { name: "전체 회원 조회" });
  const save = dialog.getByRole("button", { name: "권한 저장" });
  const create = dialog.getByRole("checkbox", { name: "그룹 수업 개설" });
  await open("김서윤");
  await expect(create).toBeChecked();
  await expect(save).toBeDisabled();
  await expect.poll(() => dialog.evaluate((el) =>
    [el, ...el.querySelectorAll(".menu-dialog-content, fieldset")].every((item) =>
      item.scrollWidth <= item.clientWidth + 1))).toBe(true);
  await dialog.getByRole("button", { name: "개설과 수정 모두 선택" }).click();
  await expect(read).not.toBeChecked();
  await expect(other).not.toBeChecked();
  await expect(cancel).not.toBeChecked();
  await cancel.click();
  await other.click();
  await read.click();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(list.getByText("권한 저장 완료")).toBeVisible();
  expect(grants[41].sort()).toEqual(catalog.map((p) => p.code).sort());
  await open("박가을");
  await expect(read).toBeChecked();
  await expect(create).not.toBeChecked();
  await dialog.getByRole("button", { name: "취소" }).click();
  await open("김서윤");
  await expect(read).toBeChecked();
  await expect(other).toBeChecked();
  await expect(cancel).toBeChecked();
  await cancel.click();
  await other.click();
  await read.click();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(grants[41].sort()).toEqual(["LESSON_CREATE:GROUP", "LESSON_UPDATE:GROUP"]);
  expect(grants[42]).toEqual(["MEMBER_READ"]);
  await open("이하늘");
  await expect(read).toBeDisabled();
  await expect(save).toBeDisabled();
  expect(writes).toEqual(["members/41/permissions", "members/41/permissions"]);
});

test("전체 회원 조회 권한이 있는 강사에게만 읽기 전용 메뉴가 보인다", async ({ page }) => {
  await page.clock.install();
  let granted = false;
  const member = { id: 23, role: "MEMBER", name: "김봄", email: "spring@example.invalid", phoneNumber: "01000000000" };
  const memberRequests: string[] = [];
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(4);
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 41, role: "INSTRUCTOR", name: "강지수", permissions: granted ? ["MEMBER_READ"] : [] },
      "notifications/unread-count": { unreadCount: 0 },
    };
    if (path === "members" || path === "reservations") {
      memberRequests.push(route.request().method() + " " + path + " " + (url.searchParams.get("role") ?? url.searchParams.get("memberId")));
      if (!granted) return route.fulfill({ status: 403, json: { code: "PERMISSION_DENIED" } });
    }
    const list = path === "members" ? [member] : path === "reservations" ? [{
      id: 1, member, lesson: { id: 1, title: "리포머 기초", startAt: "2026-12-06T01:00:00Z" }, status: "RESERVED",
    }] : [];
    await route.fulfill({ json: data[path] ?? {
      content: list, pageInfo: { page: 1, size: 25, totalPages: 1, totalElements: list.length },
    } });
  });
  const nav = page.getByRole("navigation");
  const menu = nav.getByRole("button", { name: "회원 조회", exact: true });
  const openNavigation = async () => {
    await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
    if (!(await nav.first().isVisible())) await page.getByRole("button", { name: "메뉴 열기" }).click();
    await expect(nav.getByRole("button", { name: "수업", exact: true }).first()).toBeVisible();
    await expect(nav.getByRole("button", { name: "부재 신청" })).toHaveCount(0);
    await expect(page.getByText("내 부재 승인 대기")).toHaveCount(0);
  };
  await page.goto("/");
  await openNavigation();
  await expect(menu).toHaveCount(0);
  expect(memberRequests).toEqual([]);
  granted = true;
  await page.reload();
  await openNavigation();
  await menu.first().click();
  await page.getByRole("button", { name: "김봄 예약 내역" }).click();
  await expect(page.getByRole("dialog")).toContainText("리포머 기초");
  await expect(page.getByRole("dialog").getByRole("button", { name: /취소|수정|출결|복원/ })).toHaveCount(0);
  expect([...new Set(memberRequests)]).toEqual(["GET members MEMBER", "GET reservations 23"]);
  granted = false;
  await page.clock.fastForward(61_000);
  await expect(page.getByRole("dialog")).toBeHidden();
  await openNavigation();
  await expect(menu).toHaveCount(0);
  await expect(page.getByText("김봄")).toHaveCount(0);
});

test("담당 강사의 수업 조회, 공개 설정, 전체 취소 권한이 독립적으로 반영된다", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-12T09:00:00+09:00") });
  let permissions: string[] = [];
  const lessons = ["담당 리포머", "타 강사 체어", "비공개 체어"].map((title, i) => ({
    id: 101 + i, title, instructor: { id: 41 + i, name: ["박강사", "이강사", "최강사"][i] },
    lessonType: { id: 1, code: "GROUP", name: "그룹" },
    room: { id: 1, name: "A룸" }, status: i === 2 ? "CREATED" : "PUBLISHED",
    startAt: "2026-12-12T0" + (i + 1) + ":00:00Z",
    endAt: "2026-12-12T0" + (i + 1) + ":50:00Z", capacity: 6, reservedCount: 0,
  }));
  const otherRosters: string[] = [];
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4);
    if (/^lessons\/10[23]\/reservations/.test(path)) otherRosters.push(path);
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 41, role: "INSTRUCTOR", name: "박강사", permissions },
      "notifications/unread-count": { unreadCount: 0 },
      ...Object.fromEntries(lessons.map((lesson) => ["lessons/" + lesson.id, lesson])),
    };
    const list = path === "lessons" ? lessons : [];
    await route.fulfill({json: data[path] ?? { content: list,
      pageInfo: { page: 1, size: 100, totalPages: 1, totalElements: list.length } }});
  });
  await page.goto("/");
  const own = page.locator(".studio-home-lessons .studio-lesson").first();
  await own.click();
  const rows = page.locator(".studio-list-table tbody tr[data-selectable]");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("담당 리포머");
  await expect(page.getByRole("button", { name: "시간표 편집" })).toHaveCount(0);
  permissions = ["LESSON_READ_PUBLIC", "LESSON_UPDATE:GROUP", "LESSON_CANCEL:GROUP"];
  await expect.poll(async () => {
    await page.clock.fastForward(61_000);
    return rows.count();
  }).toBe(2);
  const popup = page.getByRole("dialog");
  if (await popup.isVisible()) await popup.getByRole("button", { name: "닫기" }).click();
  await rows.filter({ hasText: "타 강사 체어" }).click();
  await expect(page.getByText("담당 수업의 예약자만 볼 수 있습니다")).toBeVisible();
  expect(otherRosters).toEqual([]);
  const detail = page.getByRole("button", { name: "수업 상세 보기", exact: true });
  await detail.first().click();
  const publish = page.getByRole("button", { name: "공개 설정", exact: true });
  const cancel = page.getByRole("button", { name: "수업 전체 취소", exact: true });
  await expect(page.getByRole("heading", { name: "타 강사 체어" })).toBeVisible();
  await expect(publish).toHaveCount(0);
  await expect(cancel).toHaveCount(0);
  permissions = ["LESSON_UPDATE:GROUP"];
  await page.goto("/");
  await own.click();
  await expect(rows).toHaveCount(1);
  await detail.first().click();
  await expect(publish).toBeVisible();
  await expect(cancel).toHaveCount(0);
  permissions = ["LESSON_CANCEL:GROUP"];
  await expect.poll(async () => {
    await page.clock.fastForward(61_000);
    return cancel.isVisible();
  }).toBe(true);
  await expect(publish).toHaveCount(0);
  permissions = [];
  await expect.poll(async () => {
    await page.clock.fastForward(61_000);
    return cancel.count();
  }).toBe(0);
  expect(otherRosters).toEqual([]);
});
