import { expect, test, type Page } from "@playwright/test";

const email = "new-instructor@example.invalid";
const member = {
  id: 44, email, name: "김하늘", phoneNumber: "01012345678", birthDate: "1992-01-01",
  status: "ACTIVE", role: "MEMBER", permissions: [], createdAt: "2026-01-02T00:00:00Z",
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const checkbox = (page: Page) => page.getByRole("checkbox", { name: "강사", exact: true });

async function openRegistration(page: Page) {
  const writes: string[] = [];
  let current = member;
  const empty = { content: [], pageInfo: { page: 1, size: 25, totalPages: 0, totalElements: 0 } };
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(4);
    if (request.method() !== "GET" && path !== "auth/refresh") writes.push(path);
    if (path === "auth/email-verifications" || path === "auth/password-reset-requests") {
      expect(request.postDataJSON()).toEqual({ email });
      return route.fulfill({ status: 204 });
    }
    if (path === "auth/email-verifications/confirm") {
      expect(request.postDataJSON()).toEqual({ email, code: "012345" });
      return route.fulfill({ json: { emailVerificationToken: "verified" } });
    }
    if (path === "auth/sign-up") {
      expect(request.postDataJSON()).toEqual({
        email, emailVerificationToken: "verified", name: member.name, phoneNumber: member.phoneNumber,
        birthDate: expect.stringMatching(/^1992-/), password: "SamplePass123!",
      });
      return route.fulfill({ status: 201, json: member });
    }
    if (path === "members/44" && request.method() === "PATCH") {
      expect(request.postDataJSON()).toEqual({ role: "INSTRUCTOR" });
      current = { ...member, role: "INSTRUCTOR" };
    }
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, role: "ADMIN", name: "관리자" },
      "members/44": current,
      "members/44/permissions": { permissions: [] },
      "members/44/availability": { slots: [] },
      "permissions": { permissions: [] },
      "notifications/unread-count": { unreadCount: 0 },
      "member-directory": {
        ...empty, counts: { CURRENT: 0, ENDED: 0, UNKNOWN: 1 },
        content: [{ ...member, memberId: 44, historicalId: null, phone: member.phoneNumber, saleCount: 0, remainingCount: null }],
      },
    };
    return route.fulfill({ json: data[path] ?? empty });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const group = button(page, "강사 관리").first();
  if (!(await group.isVisible())) await button(page, "메뉴 열기").click();
  await group.click();
  await button(page, "강사 목록").first().click();
  await button(page, "강사 등록").click();
  return writes;
}

test("이메일 인증과 비밀번호 설정 후 강사를 선택해 저장해야 역할이 바뀐다", async ({ page }) => {
  const writes = await openRegistration(page);
  await expect(checkbox(page)).toHaveCount(0);
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await button(page, "인증 코드 받기").click();
  await expect(page.getByLabel("인증 코드", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("이메일", { exact: true })).toHaveValue(email);
  await page.getByLabel("인증 코드", { exact: true }).fill("012345");
  await button(page, "인증 코드 확인").click();
  await expect(page.getByLabel("인증된 이메일")).toHaveValue(email);
  await page.getByLabel("이름", { exact: true }).fill(member.name);
  await page.getByLabel("생년월일", { exact: true }).click();
  await page.locator(".date-picker-popup select").first().selectOption("1992");
  await page.locator(".date-picker-popup button[data-day]:enabled").nth(10).click();
  await page.getByLabel("휴대전화").fill(member.phoneNumber);
  await page.getByLabel("비밀번호", { exact: true }).fill("SamplePass123!");
  const confirm = page.getByLabel("비밀번호 확인");
  await confirm.fill("WrongPass123!");
  const create = page.getByRole("button", { name: /회원 계정 만들고/ });
  await create.click();
  await expect(page.getByText("비밀번호가 일치하지 않습니다.")).toBeVisible();
  await confirm.fill("SamplePass123!");
  await create.click();
  await expect(checkbox(page)).not.toBeChecked();
  const save = button(page, "강사 권한 저장");
  await expect(save).toBeDisabled();
  await checkbox(page).check();
  await checkbox(page).uncheck();
  await expect(save).toBeDisabled();
  expect(writes).toEqual(["auth/email-verifications", "auth/email-verifications/confirm", "auth/sign-up"]);
  await checkbox(page).check();
  await save.click();
  await expect(page.getByRole("heading", { name: "김하늘 강사 상세" })).toBeVisible();
  await button(page, "비밀번호 설정 메일 보내기").click();
  await button(page, "메일 발송").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(writes.slice(3)).toEqual(["members/44", "auth/password-reset-requests"]);
});

test("기존 회원 권한 부여는 취소할 수 있고 저장 실패 후 재가입 없이 다시 시도한다", async ({ page }) => {
  const writes = await openRegistration(page);
  await button(page, "기존 회원 찾기").click();
  await page.getByRole("tab", { name: /확인 필요/ }).click();
  await button(page, "회원 상세").click();
  await button(page, "권한 부여").click();
  await checkbox(page).check();
  await button(page, "취소").click();
  expect(writes).toEqual([]);
  await button(page, "권한 부여").click();
  await expect(checkbox(page)).not.toBeChecked();
  await checkbox(page).check();
  await page.route("**/v1/members/44", (route) =>
    route.fulfill({ status: 500, json: { detail: "역할 변경 실패" } }), { times: 1 });
  await button(page, "강사 권한 저장").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("역할 변경 실패");
  await button(page, "강사 권한 저장").click();
  await expect(page.getByRole("heading", { name: "김하늘 강사 상세" })).toBeVisible();
  expect(writes).toEqual(["members/44"]);
});
