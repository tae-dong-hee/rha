import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function openInstructors(page: Page, menu: "강사 목록" | "퇴사 관리") {
  let instructors = ["ACTIVE", "INACTIVE", "RESIGNED"].map((status, index) => ({
    id: index + 10,
    status,
    role: "INSTRUCTOR",
    name: ["김강사", "이강사", "박강사"][index],
    resignationDate: "2026-10-01",
    phoneNumber: "01012345678",
    email: `teacher${index}@example.invalid`,
    birthDate: "1990-01-02",
    address: "서울시",
    createdAt: "2026-01-01T00:00:00Z",
  }));
  const deleted: string[] = [];
  const catalog = [
    { code: "MEMBER_READ", name: "전체 회원 조회" },
    { code: "LESSON_READ_PUBLIC", name: "다른 강사 공개 수업 조회" },
    ...["CREATE", "UPDATE", "CANCEL"].map((kind) => ({
      code: `LESSON_${kind}:GROUP`,
      name: "그룹 수업",
    })),
  ];
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(4);
    if (request.method() === "DELETE") {
      deleted.push(path);
      if (path !== "members/12") return route.fulfill({ status: 409 });
      instructors = instructors.filter((member) => member.id !== 12);
      return route.fulfill({ status: 204 });
    }
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, role: "ADMIN", name: "관리자" },
      "notifications/unread-count": { unreadCount: 0 },
      permissions: { permissions: catalog },
    };
    const target = instructors.find((m) => path === "members/" + m.id);
    if (target) return route.fulfill({ json: target });
    if (path.endsWith("/permissions"))
      return route.fulfill({ json: { permissions: [] } });
    if (path.endsWith("/availability"))
      return route.fulfill({ json: { slots: [] } });
    const list = path === "members" ? instructors : [];
    return route.fulfill({
      json: data[path] ?? {
        content: list,
        pageInfo: {
          page: 1,
          size: 25,
          totalElements: list.length,
          totalPages: 1,
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const group = button(page, "강사 관리").first();
  if (!(await group.isVisible())) await button(page, "메뉴 열기").click();
  await group.click();
  await button(page, menu).first().click();
  return deleted;
}

test("퇴사 관리에서 퇴사 완료 강사만 확인 후 삭제된다", async ({ page }) => {
  const deleted = await openInstructors(page, "퇴사 관리");
  await expect(page.getByRole("button", { name: /강사 삭제/ })).toHaveCount(1);
  const remove = button(page, "박강사 강사 삭제");
  await remove.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("복구할 수 없습니다");
  await expect(dialog).toContainText("정산 이력은 보존");
  await dialog.getByRole("button", { name: "취소" }).click();
  expect(deleted).toEqual([]);
  await remove.click();
  await dialog.getByRole("button", { name: "강사 삭제" }).click();
  await expect(page.getByText("박강사", { exact: true })).toHaveCount(0);
  await expect(page.getByText("김강사", { exact: true })).toBeVisible();
  expect(deleted).toEqual(["members/12"]);
});

test("강사 상세의 운영 설정과 저장 버튼이 겹치지 않고 한 영역에서 스크롤된다", async ({
  page,
}) => {
  const deleted = await openInstructors(page, "강사 목록");
  await button(page, "김강사 강사 시간표 보기").click();
  await button(page, "강사 상세").click();
  const save = button(page, "변경사항 저장");
  await expect(save).toBeDisabled();
  await expect(button(page, "강사 삭제")).toHaveCount(0);
  await button(page, "평일만 선택").click();
  await expect(save).toBeEnabled();
  const form = page.locator(".instructor-settings-grid");
  expect(
    await form.evaluate((grid) => {
      const tab = grid.closest('[role="tabpanel"]')!;
      const body = grid.closest(".workspace-body")!;
      const bar = grid.parentElement!.querySelector(".admin-form-actions")!;
      return {
        overlap:
          bar.getBoundingClientRect().top < grid.getBoundingClientRect().bottom,
        nestedScroll: tab.scrollHeight > tab.clientHeight + 1,
        overflow: body.scrollWidth > body.clientWidth + 1,
      };
    }),
  ).toEqual({ overlap: false, nestedScroll: false, overflow: false });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport({ ratio: 0.95 });
  await save.click();
  await expect(page.getByRole("alertdialog")).toContainText("운영 설정 저장");
  await button(page, "취소").click();
  await button(page, "목록으로").click();
  await button(page, "박강사 강사 시간표 보기").click();
  await button(page, "강사 상세").click();
  await button(page, "강사 삭제").click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "강사 삭제" })
    .click();
  await expect(button(page, "강사 등록")).toBeVisible();
  await expect(page.getByText("박강사", { exact: true })).toHaveCount(0);
  expect(deleted).toEqual(["members/12"]);
});
