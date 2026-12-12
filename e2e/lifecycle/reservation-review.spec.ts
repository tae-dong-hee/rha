import { test, expect, type Page } from "@playwright/test";
import { credentials, loginAs } from "../tests/fixtures/auth";

const notificationInbox = (page: Page) =>
  page.getByRole("button", { name: /^알림함/ }).click();
async function openNotice(page: Page, title: string, action: string) {
  await notificationInbox(page);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.getByRole("dialog").getByRole("button", { name: action }).click();
}

test("회원 취소 신청, 관리자 확정과 복원, 세 역할의 상태와 이용권 잔여 횟수", async ({
  browser,
  request,
  baseURL,
}) => {
  if (!process.env.QA_LESSON_ID || new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("격리된 e2e/ci/run.sh 환경에서 실행하세요.");
  const auth = await request.post("/v1/auth/login", {
    data: credentials("MEMBER"),
  });
  expect(auth.ok()).toBe(true);
  const headers = {
    Authorization: "Bearer " + (await auth.json()).accessToken,
  };
  const booking = await request.post("/v1/reservations", {
    headers,
    data: { lessonId: Number(process.env.QA_LESSON_ID) },
  });
  expect(booking.status()).toBe(201);
  const { id, pass } = await booking.json();
  expect(pass.remainingCount).toBe(5);
  const balance = async (count: number) => {
    const response = await request.get("/v1/reservations/" + id, { headers });
    expect(response.ok()).toBe(true);
    expect((await response.json()).pass.remainingCount).toBe(count);
  };
  const member = await browser.newPage({ baseURL });
  const admin = await browser.newPage({ baseURL });
  const instructor = await browser.newPage({ baseURL });
  try {
    await loginAs(member, "MEMBER");
    const myReservations = () =>
      member
        .getByRole("navigation")
        .getByRole("button", { name: /내 예약/ })
        .click();
    await myReservations();
    await member
      .getByRole("button", { name: "취소 신청", exact: true })
      .click();
    await member.getByRole("button", { name: "취소 신청하기" }).click();
    await expect(
      member.getByText("취소 신청 중", { exact: true }),
    ).toBeVisible();
    await balance(5);

    await loginAs(admin, "ADMIN");
    await notificationInbox(admin);
    const bookingTitle = "테스트회원 봄 회원이 수업을 예약했습니다";
    const notice = admin.getByRole("button", { name: new RegExp(bookingTitle) });
    await expect(notice.locator("strong")).toHaveText(bookingTitle);
    await expect(notice.getByText("총 6회 중 5회 남음")).toBeVisible();
    await expect(notice).toContainText("리포머 코어");
    await notice.click();
    const detail = admin.getByRole("dialog", { name: bookingTitle });
    await expect(detail.getByText("총 6회 중 5회 남음", { exact: true })).toBeVisible();
    await expect(detail.getByRole("button", { name: "수업 상세 보기" })).toBeVisible();
    await detail.getByRole("button", { name: "닫기" }).click();
    await openNotice(
      admin,
      "회원이 예약 취소를 신청했습니다",
      "관련 페이지로 이동",
    );
    const row = admin.getByRole("row").filter({ hasText: "테스트회원 봄" });
    async function decide(action: string) {
      await row.getByRole("button", { name: action, exact: true }).click();
      await admin
        .getByRole("dialog")
        .getByRole("button", { name: action, exact: true })
        .click();
    }
    await decide("취소 확정");
    await expect(row.getByRole("button", { name: "예약 복원" })).toBeVisible();
    await balance(6);
    await notificationInbox(member);
    await expect(
      member.getByRole("button", { name: /예약이 취소되었습니다/ }),
    ).toContainText("6회 남음");
    await admin.setViewportSize({ width: 320, height: 568 });
    const restore = admin.getByRole("button", {
      name: "예약 복원",
      exact: true,
    });
    await restore.click();
    const dialog = admin.getByRole("dialog", { name: "예약 복원" });
    for (const element of [
      dialog,
      dialog.locator(".menu-dialog-content"),
      ...(await dialog.getByRole("button").all()),
    ]) {
      const rect = await element.boundingBox();
      expect(rect).not.toBeNull();
      expect(rect!.x).toBeGreaterThanOrEqual(0);
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(321);
      expect(rect!.y + rect!.height).toBeLessThanOrEqual(569);
    }
    await dialog
      .getByRole("button", { name: "예약 복원", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await admin.setViewportSize({ width: 1366, height: 768 });
    await expect(row).toContainText("예약 완료 (복원)");
    await expect(row.getByRole("button", { name: "예약 복원" })).toHaveCount(0);
    await balance(5);
    await myReservations();
    await expect(
      member.getByRole("row").filter({ hasText: "리포머 코어" }),
    ).toContainText("예약 완료 (복원)");
    await expect(
      member.getByRole("button", { name: "취소 신청", exact: true }),
    ).toHaveCount(0);
    await notificationInbox(member);
    for (const [title, count] of [
      ["예약이 완료되었습니다", 5],
      ["예약이 취소되었습니다", 6],
      ["예약이 복원되었습니다", 5],
    ] as const)
      await expect(
        member.getByRole("button", { name: new RegExp(title) }),
      ).toContainText(count + "회 남음");
    await loginAs(instructor, "INSTRUCTOR");
    await openNotice(
      instructor,
      "회원이 수업을 예약했습니다",
      "수업 상세 보기",
    );
    const roster = instructor
      .getByRole("row")
      .filter({ hasText: "테스트회원 봄" });
    await expect(roster).toContainText("예약 완료 (복원)");
    await roster.getByRole("button", { name: "정보 보기" }).click();
    await expect(instructor.getByRole("dialog")).toContainText(
      "총 6회 중 5회 남음",
    );
  } finally {
    await Promise.all([member.close(), admin.close(), instructor.close()]);
  }
});
