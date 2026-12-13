import { expect, test, type Page } from "@playwright/test";

const email = "resume@example.invalid";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const code = (page: Page) => page.getByLabel("인증 코드", { exact: true });

test.beforeEach(async ({ context }) => {
  await context.route("**/v1/auth/refresh", (route) =>
    route.fulfill({ status: 401 }),
  );
});

async function requestCode(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "이메일 인증 후 회원가입" }).click();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await button(page, "인증 코드 받기").click();
  await expect(code(page)).toBeVisible();
}

test("뒤로 가고 창을 닫아도 재발송 없이 받은 코드로 회원가입을 이어간다", async ({
  page,
  context,
}) => {
  let sent = 0;
  await context.route("**/v1/auth/email-verifications", (route) => {
    sent++;
    return route.fulfill({ status: 204 });
  });
  await context.route("**/v1/auth/email-verifications/confirm", (route) => {
    expect(route.request().postDataJSON()).toEqual({ email, code: "012345" });
    return route.fulfill({
      json: { emailVerificationToken: "secret-test-token" },
    });
  });
  await requestCode(page);
  await code(page).fill("012345");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "012345",
  );
  await page.goBack();
  await expect(button(page, "로그인")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "회원가입 이어하기" }),
  ).toBeVisible();
  const reopened = await context.newPage();
  await page.close();
  await reopened.goto("/");
  await expect(reopened.getByLabel("이메일", { exact: true })).toHaveValue(
    email,
  );
  await expect(code(reopened)).toHaveValue("");
  await code(reopened).fill("012345");
  await button(reopened, "인증 코드 확인").click();
  await expect(reopened.getByLabel("인증된 이메일")).toHaveValue(email);
  expect(sent).toBe(1);
  expect(
    await reopened.evaluate(() => JSON.stringify(localStorage)),
  ).not.toContain("secret-test-token");
  await reopened.reload();
  await expect(button(reopened, "로그인")).toBeVisible();
});

test("재발송하면 만료 시각이 갱신되고 이메일 변경과 만료 후에는 복원하지 않는다", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await page.route("**/v1/auth/email-verifications", (route) =>
    route.fulfill({ status: 204 }),
  );
  await requestCode(page);
  await page.clock.setFixedTime(now + 240_000);
  await button(page, "인증 코드 다시 받기").click();
  await expect(page.getByText("인증 코드를 다시 요청했습니다.")).toBeVisible();
  await page.clock.setFixedTime(now + 301_000);
  await page.reload();
  await expect(code(page)).toBeVisible();
  await button(page, "이메일 변경").click();
  await expect(page.getByLabel("이메일", { exact: true })).toHaveValue("");
  await requestCode(page);
  await page.clock.setFixedTime(now + 601_000);
  await page.reload();
  await expect(button(page, "로그인")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    email,
  );
});

test("저장소가 차단되어도 이메일과 이미 받은 코드를 직접 입력한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  });
  await page.route("**/v1/auth/email-verifications/confirm", (route) => {
    expect(route.request().postDataJSON()).toEqual({ email, code: "012345" });
    return route.fulfill({ json: { emailVerificationToken: "verified" } });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "이메일 인증 후 회원가입" }).click();
  await button(page, "이미 받은 인증 코드 입력").click();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await code(page).fill("012345");
  await button(page, "인증 코드 확인").click();
  await expect(page.getByLabel("인증된 이메일")).toHaveValue(email);
});

test("재설정은 안내와 직접 입력 단계를 복원하고 메일 링크를 우선한다", async ({
  page,
}) => {
  let sent = 0;
  await page.route("**/v1/auth/password-reset-requests", (route) => {
    sent++;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/v1/auth/password-resets", (route) => {
    expect(route.request().postDataJSON().token).toBe("prt_link");
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요?" }).click();
  await page.getByLabel("이메일").fill(email);
  await button(page, "재설정 안내 요청").click();
  await expect(button(page, "비밀번호 재설정 진행")).toBeVisible();
  await page.reload();
  await button(page, "비밀번호 재설정 진행").click();
  await page.getByLabel("재설정 토큰").fill("prt_manual");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("SamplePass123!");
  await page.reload();
  await expect(page.getByLabel("재설정 토큰")).toHaveValue("");
  await expect(page.getByLabel("새 비밀번호", { exact: true })).toHaveValue("");
  await page.goto("/password-reset#token=prt_link");
  await expect(
    page.getByRole("heading", { name: "새 비밀번호 설정" }),
  ).toBeVisible();
  await expect(page.getByLabel("재설정 토큰")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(
    /prt_|SamplePass|resume@/,
  );
  await page.getByLabel("새 비밀번호", { exact: true }).fill("SamplePass123!");
  await page.getByLabel("새 비밀번호 확인").fill("SamplePass123!");
  await button(page, "비밀번호 변경").click();
  await expect(
    page.getByRole("heading", { name: "비밀번호 변경 완료" }),
  ).toBeVisible();
  await page.reload();
  await expect(button(page, "로그인")).toBeVisible();
  expect(sent).toBe(1);
});

test("직접 입력으로 이동해도 최초 요청 30분 뒤에는 비밀번호 찾기를 복원하지 않는다", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await page.route("**/v1/auth/password-reset-requests", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto("/");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요?" }).click();
  await page.getByLabel("이메일").fill(email);
  await button(page, "재설정 안내 요청").click();
  await expect(button(page, "비밀번호 재설정 진행")).toBeVisible();
  await page.clock.setFixedTime(now + 29 * 60_000);
  await button(page, "비밀번호 재설정 진행").click();
  await expect(page.getByLabel("재설정 토큰")).toBeVisible();
  await page.clock.setFixedTime(now + 30 * 60_000);
  await page.reload();
  await expect(button(page, "로그인")).toBeVisible();
});
