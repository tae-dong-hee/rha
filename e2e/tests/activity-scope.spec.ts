import { expect, test } from "@playwright/test";

for (const scope of ["OPERATIONS", "SYSTEM"]) {
  test(`활동 이력에서 ${scope} 조회 범위와 공통 운영 내역을 표시한다`, async ({ page }) => {
    const pageInfo = { page: 1, size: 10, totalPages: 1, totalElements: 2 };
    await page.route("**/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname.split("/v1/")[1];
      const responses: Record<string, unknown> = {
        "auth/refresh": { accessToken: "layout-test" },
        "members/me": { id: 40, name: "운영 담당", role: "ADMIN" },
        "notifications/unread-count": { unreadCount: 0 },
        "activity-log-actions": { categories: [] },
        "activity-logs": {
          scope,
          content: [{
            id: 1, occurredAt: "2026-12-01T08:00:00Z", category: "PAYMENT",
            action: "PAYMENT_RECORDED", actionName: "결제 기록", summary: "이용권 결제 등록",
            actor: { id: 72, role: "ADMIN", name: "다른 관리자" }, changes: [],
          }, {
            id: 2, occurredAt: "2026-12-01T09:20:00Z", category: "PERMISSION",
            action: "PERMISSIONS_UPDATED",
            ...(scope === "SYSTEM" ? {
              actionName: "권한 설정", summary: "관리자 권한 변경 상세",
              changes: [{field: "permissions", before: "기존 권한", after: "새 권한"}],
            } : {
              actionName: "본인 권한 변경", summary: "본인 계정의 권한이 변경되었습니다.", changes: [],
            }),
          }],
          pageInfo,
        },
      };
      await route.fulfill({
        json: responses[path] ?? { content: [], pageInfo: { ...pageInfo, totalElements: 0 } },
      });
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
    const menu = page.getByRole("navigation").getByRole("button", { name: /^활동 이력/ });
    if (!(await menu.isVisible()))
      await page.getByRole("button", { name: "메뉴 열기" }).click();
    await menu.click();
    const notice = page.locator(".admin-table-description");
    await expect(notice).toContainText(scope === "SYSTEM"
      ? "시스템 관리자 계정 인증, 권한 변경 상세와 운영 이력을 모두 조회"
      : "관리자 로그인, 로그인 실패, 로그아웃, 비밀번호 변경과 재설정 이력은 시스템 관리자만");
    await expect(page.getByText("다른 관리자", { exact: true })).toBeVisible();
    await expect(page.getByText("이용권 결제 등록")).toBeVisible();
    const permission = page.getByRole("row").filter({
      hasText: scope === "SYSTEM" ? "관리자 권한 변경 상세" : "본인 계정의 권한이 변경되었습니다.",
    });
    await expect(permission).toBeVisible();
    const detail = permission.getByRole("button", { name: "변경 내역" });
    if (scope === "SYSTEM") {
      await detail.click();
      await expect(page.getByText("기존 권한", { exact: true })).toBeVisible();
      await expect(page.getByText("새 권한", { exact: true })).toBeVisible();
    } else {
      await expect(notice).toContainText("본인 계정의 변경 사실과 시각만");
      await expect(permission).toContainText("18:20");
      await expect(permission).not.toContainText("시스템");
      await expect(detail).toHaveCount(0);
    }
  });
}
