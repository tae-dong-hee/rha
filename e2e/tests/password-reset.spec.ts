import { test, expect } from "@playwright/test";

test("메일 발송 요청 후 토큰을 직접 입력해 비밀번호를 바꿀 수 있다", async ({ page }) => {
  await page.route("**/v1/auth/password-reset-requests", (route) => route.fulfill({ status: 204 }));
  await page.route("**/v1/auth/password-resets", (route) => route.fulfill({ status: 204 }));
  await page.goto("/");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요?" }).click();
  await page.getByLabel("이메일").fill("qa@example.invalid");
  await page.getByRole("button", { name: "재설정 안내 요청", exact: true }).click();
  await page.getByRole("button", { name: "비밀번호 재설정 진행" }).click();
  await expect(page.getByRole("heading", { name: "새 비밀번호 설정" })).toBeVisible();
  await page.getByLabel("재설정 토큰").fill("  example-only-token  ");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("SamplePass123!");
  await page.getByLabel("새 비밀번호 확인").fill("SamplePass123!");
  const submitted = page.waitForRequest("**/v1/auth/password-resets");
  await page.getByRole("button", { name: "비밀번호 변경", exact: true }).click();
  expect((await submitted).postDataJSON()).toEqual({ token: "example-only-token", newPassword: "SamplePass123!" });
  await expect(page.getByRole("heading", { name: "비밀번호 변경 완료" })).toBeVisible();
});

test("로그인 오류는 테두리 없이 표시되고 이미 받은 토큰으로 진행할 수 있다", async ({ page }) => {
  await page.route("**/v1/auth/login", (route) =>
    route.fulfill({ status: 401, json: { code: "INVALID_CREDENTIALS", detail: "이메일 또는 비밀번호가 올바르지 않습니다." } }),
  );
  await page.goto("/");
  await page.getByLabel("이메일").fill("qa@example.invalid");
  await page.getByLabel("비밀번호", { exact: true }).fill("WrongPass123!");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  const error = page.locator("form").getByRole("alert");
  await expect(error).toBeVisible();
  await expect(error).toHaveCSS("border-top-width", "0px");
  await expect(error).toHaveCSS("box-shadow", "none");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요?" }).click();
  await page.getByRole("button", { name: "받은 토큰으로 재설정" }).click();
  await expect(page.getByLabel("재설정 토큰")).toBeEditable();
});
