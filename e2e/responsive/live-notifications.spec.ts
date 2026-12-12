import { test, expect, type Page } from "@playwright/test";
import type { Role } from "../tests/fixtures/auth";

function notice(id: number, title: string, type = "LESSON_CANCELED") {
  return {
    id,
    title,
    type,
    read: false,
    message: "12월 15일 10:00 리포머 밸런스 수업이 취소되었습니다.",
    createdAt: "2026-12-12T07:30:00Z",
    relatedType: "LESSON",
    relatedId: 18,
  };
}

async function inbox(page: Page, role: Role) {
  const items = [notice(1, "수업이 취소되었습니다")];
  const reads: number[] = [];
  await page.clock.install({ time: new Date("2026-12-12T07:30:00Z") });
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4);
    const read = path.match(/^notifications\/(\d+)\/read$/);
    if (read && route.request().method() === "PUT") {
      const id = Number(read[1]);
      reads.push(id);
      items.find((item) => item.id === id)!.read = true;
      return route.fulfill({ status: 204 });
    }
    const content = path === "notifications" ? items : [];
    const responses: Record<string, unknown> = {
      "auth/refresh": { accessToken: "notification-fixture" },
      "members/me": { id: 42, name: "김서윤", role },
      "notifications/unread-count": {
        unreadCount: items.filter((item) => !item.read).length,
      },
    };
    await route.fulfill({
      json: responses[path] ?? {
        content,
        pageInfo: {
          page: 1,
          size: 20,
          totalElements: content.length,
          totalPages: 1,
        },
      },
    });
  });
  const initial = page.waitForResponse(/notifications\?page=1&size=20/);
  await page.goto("/");
  await initial;
  await expect(page.getByRole("button", { name: /알림함, 읽지 않은 알림 1건/ })).toBeVisible();
  const popup = page.getByRole("complementary", { name: "새 알림" });
  await expect(popup).toHaveCount(0);
  return { items, reads, popup };
}

for (const role of ["ADMIN", "MEMBER", "INSTRUCTOR"] as const) {
  test(role + " 새 알림 표시 위치와 읽음 처리", async ({ page }) => {
    const { items, reads, popup } = await inbox(page, role);
    const mobile = test.info().project.use.isMobile || page.viewportSize()!.width < 768;
    const latest =
      role === "ADMIN"
        ? {
            ...notice(4, "회원이 예약 취소를 신청했습니다", "RESERVATION_CANCELED_BY_MEMBER"),
            message: "박지우 회원이 12월 15일 10:00 리포머 밸런스 수업 예약 취소를 신청했습니다.",
          }
        : notice(4, "수업이 취소되었습니다");
    items.unshift(
      latest,
      { ...notice(3, "수업이 취소되었습니다"), read: true },
      {
        ...notice(2, "수업 일정 안내", "SCHEDULE"),
        message: "수업 일정을 확인해 주세요.",
      },
    );
    await page.clock.fastForward(10_500);
    await expect(page.getByRole("button", { name: /알림함, 읽지 않은 알림 3건/ })).toBeVisible();
    if (!mobile && role !== "ADMIN") {
      await expect(popup).toHaveCount(0);
      return;
    }
    await expect(popup).toContainText(latest.title);
    await expect(popup).toContainText("외 1건");
    const box = (await popup.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    if (mobile) {
      expect(Math.abs(box.x * 2 + box.width - width)).toBeLessThan(20);
      expect(box.y).toBeLessThan(50);
    } else {
      const footer = (await page.locator(".app-footer").boundingBox())!;
      const gap = footer.y - (box.y + box.height);
      expect(width - box.x - box.width).toBeLessThan(50);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(32);
    }
    await popup.getByRole("button", { name: "새 알림 닫기" }).click();
    expect(reads).toEqual([]);
    await expect(popup).toContainText("수업 일정 안내");
    await popup.getByRole("button", { name: /수업 일정 안내/ }).click();
    const dialog = page.getByRole("dialog", { name: "수업 일정 안내" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("관련 페이지로 이동")).toBeVisible();
    expect(reads).toEqual([2]);
    await dialog.getByRole("button", { name: "닫기" }).click();
    await page.clock.fastForward(10_500);
    await expect(popup).toHaveCount(0);
    await expect(page.getByRole("button", { name: /알림함, 읽지 않은 알림 2건/ })).toBeVisible();
  });
}

test("관리자 알림은 컴퓨터에서 유지되고 모바일에서는 읽음 처리 없이 사라진다", async ({ page }) => {
  const { items, reads, popup } = await inbox(page, "ADMIN");
  items.unshift(notice(2, "수업이 취소되었습니다"));
  await page.clock.fastForward(10_500);
  await expect(popup).toContainText("수업이 취소되었습니다");
  const mobile = (await popup.getAttribute("data-mobile")) === "true";
  await page.clock.fastForward(9_000);
  if (mobile) await expect(popup).toHaveCount(0);
  else await expect(popup).toBeVisible();
  expect(reads).toEqual([]);
});

test("다른 기기에서 읽은 알림은 팝업에서 제거한다", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rha-theme", "dark"));
  const { items, reads, popup } = await inbox(page, "ADMIN");
  const latest = {
    ...notice(4, "회원이 수업을 예약했습니다", "RESERVATION_CREATED_BY_MEMBER"),
    message: "정하늘 회원이 12월 15일 10:00 리포머 밸런스 수업을 예약했습니다.",
  };
  items.unshift(
    latest,
    {
      ...notice(3, "부재 신청이 접수되었습니다", "ABSENCE_REQUESTED"),
      message: "김다은 강사가 12월 16일 10:00 ~ 12월 16일 12:00 부재를 신청했습니다.",
    },
    notice(2, "수업이 취소되었습니다"),
  );
  await page.clock.fastForward(10_500);
  await expect(popup).toContainText(latest.title);
  await expect(popup).toContainText("외 2건");
  items.forEach((item) => (item.read = true));
  await page.clock.fastForward(10_500);
  await expect(page.getByRole("button", { name: /알림함, 읽지 않은 알림 0건/ })).toBeVisible();
  await expect(popup).toHaveCount(0);
  expect(reads).toEqual([]);
});

test("알림함을 보고 있을 때도 새 알림과 진동은 한 번만 전달한다", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vibrate", {
      value: () => {
        const count = Number(sessionStorage.getItem("vibration-count") ?? 0);
        sessionStorage.setItem("vibration-count", String(count + 1));
        return true;
      },
    });
  });
  const { items, popup } = await inbox(page, "ADMIN");
  await page.getByRole("button", { name: /알림 소리와 진동 켜기/ }).click();
  await page.getByRole("button", { name: /알림함, 읽지 않은/ }).click();
  const list = page.locator(".notification-inbox-table");
  await expect(list).toBeVisible();
  items.unshift(notice(2, "수업 변경 안내", "SCHEDULE"));
  await page.clock.fastForward(10_500);
  await expect(popup).toContainText("수업 변경 안내");
  await expect(list).toContainText("수업 변경 안내");
  await popup.getByRole("button", { name: "새 알림 닫기" }).click();
  await page.clock.fastForward(10_500);
  await expect(popup).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("vibration-count"))).toBe("1");
});
