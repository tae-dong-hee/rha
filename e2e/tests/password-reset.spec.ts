import { test, expect } from "@playwright/test";

test("메일 발송 요청 후 토큰을 직접 입력해 비밀번호를 바꿀 수 있다", async ({ page }) => {
  await page.route("**/v1/auth/password-reset-requests", (route) => route.fulfill({ status: 204 }));
  await page.route("**/v1/auth/password-resets", (route) => route.fulfill({ status: 204 }));
  await page.goto("/");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요?" }).click();
  await page.getByLabel("이메일").fill("qa@example.invalid");
  await page.getByRole("button", { name: "재설정 안내 요청", exact: true }).click();
  const instructions = page.getByRole("status").filter({ hasText: "스팸함" });
  await expect(instructions.locator("p")).toHaveCount(2);
  await expect(instructions).toHaveCSS("border-width", "0px");
  await page.getByRole("button", { name: "비밀번호 재설정 진행" }).click();
  await expect(page.getByRole("heading", { name: "새 비밀번호 설정" })).toBeVisible();
  await page.getByLabel("재설정 토큰").fill("  example-only-token  ");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("SamplePass123!");
  await page.getByLabel("새 비밀번호 확인").fill("SamplePass123!");
  const submitted = page.waitForRequest("**/v1/auth/password-resets");
  await page.getByRole("button", { name: "비밀번호 변경", exact: true }).click();
  expect((await submitted).postDataJSON()).toEqual({ token: "example-only-token", newPassword: "SamplePass123!" });
  await expect(page.getByRole("heading", { name: "비밀번호 변경 완료" })).toBeVisible();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("새 비밀번호로 로그인해 주세요.", { exact: true })).toBeVisible();
});

test("로그인 오류는 테두리 없이 표시되고 비밀번호 찾기에서는 이메일을 요청한다", async ({ page }) => {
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
  await expect(page.getByRole("button", { name: "받은 토큰으로 재설정" })).toHaveCount(0);
  await expect(page.getByLabel("이메일")).toBeEditable();
  await expect(page.getByRole("button", { name: "재설정 안내 요청", exact: true })).toBeVisible();
});

test("메일 링크는 로그인 복구보다 먼저 열리고 새 비밀번호 제출 때만 토큰을 사용한다", async ({ page }) => {
  let refreshCount = 0;
  let resetCount = 0;
  await page.route("**/v1/auth/refresh", (route) => {
    refreshCount++;
    return route.fulfill({ status: 401 });
  });
  await page.route("**/v1/auth/password-resets", (route) => {
    resetCount++;
    expect(route.request().postDataJSON()).toEqual({ token: "prt_example", newPassword: "SamplePass123!" });
    return route.fulfill({ status: 204 });
  });

  await page.goto("/password-reset#token=prt_example");
  await expect(page.getByRole("heading", { name: "새 비밀번호 설정" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByLabel("재설정 토큰")).toHaveCount(0);
  expect(refreshCount).toBe(0);
  expect(resetCount).toBe(0);
  await page.getByLabel("새 비밀번호", { exact: true }).fill("SamplePass123!");
  await page.getByLabel("새 비밀번호 확인").fill("SamplePass123!");
  await page.getByRole("button", { name: "비밀번호 변경", exact: true }).click();
  await expect(page.getByRole("heading", { name: "비밀번호 변경 완료" })).toBeVisible();
  expect(resetCount).toBe(1);
  await page.getByRole("button", { name: "로그인으로 돌아가기" }).click();
  await expect(page.getByRole("heading", { name: "로그인", exact: true })).toBeVisible();
});
