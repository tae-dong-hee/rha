import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Role } from "../tests/fixtures/auth";

const title = "퇴근 후 어깨와 골반을 위한 리포머 밸런스";
const name = "김서윤알렉산드라";
const lesson = {
  id: 32,
  title,
  instructor: { id: 40, name, color: "#0B2C58" },
  room: { id: 1, name: "리포머 스튜디오 2호실" },
  lessonType: { id: 1, code: "GROUP", name: "그룹" },
  startAt: "2026-12-06T01:00:00Z",
  endAt: "2026-12-06T01:50:00Z",
  status: "PUBLISHED",
  capacity: 12,
  reservedCount: 11,
};

async function fixture(page: Page, role: Role, remainingCount = 65) {
  await page.clock.setFixedTime(new Date("2026-12-06T08:00:00+09:00"));
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4);
    const notice = {
      id: 1,
      type: "RESERVATION_RESTORED",
      title: "예약이 복원되었습니다",
      message:
        "12월 6일 10:00 " + title + " 예약이 복원되었습니다. 이용권 5회 남음.",
      createdAt: "2026-12-06T00:05:00Z",
      read: true,
    };
    const list =
      path === "lessons" ? [lesson] : path === "notifications" ? [notice] : [];
    const pass = {
      id: 1,
      passProduct: { id: 1, name: "오전 그룹 기구 필라테스 100회 정기 이용권" },
      instructor: lesson.instructor,
      totalCount: 100,
      remainingCount,
      status: "ACTIVE",
      startDate: "2026-12-01",
      endDate: "2027-12-01",
    };
    const passes = remainingCount === 3
      ? [pass, { ...pass, id: 2, remainingCount: 4 }]
      : [pass];
    const data: Record<string, unknown> = {
      "member-directory": {
        counts: { CURRENT: 6, ENDED: 0, UNKNOWN: 342 },
        content: [3, 4, 0, null].map((remainingCount, id) => ({
          id: id + 1, memberId: id + 1, historicalId: null, name, phone: "01000000000",
          remainingCount, endDate: "2027-12-01", saleCount: 0,
        })),
        pageInfo: { page: 1, size: 25, totalElements: 4, totalPages: 1 },
      },
      "lessons/32/reservations": {
        content: [{ id: 10, member: { id: 1, name }, lesson, pass, status: "RESERVED" }],
        pageInfo: { page: 1, size: 25, totalElements: 1, totalPages: 1 },
      },
      "members/me/reservations": {
        content: [{ id: 10, lesson, pass, status: "RESERVED" }],
        pageInfo: { page: 1, size: 3, totalElements: 1, totalPages: 1 },
      },
      "members/me/passes": {
        content: passes,
        pageInfo: { page: 1, size: 100, totalElements: passes.length, totalPages: 1 },
      },
      "auth/refresh": { accessToken: "readability-fixture" },
      "members/me": { id: 40, name, role },
      "notifications/unread-count": { unreadCount: 99 },
      "lessons/32": lesson,
    };
    await route.fulfill({
      json: data[path] ?? {
        content: list,
        pageInfo: {
          page: 1,
          size: 100,
          totalElements: list.length,
          totalPages: 1,
        },
      },
    });
  });
}

// Check actual painted text, including wrapped lines, against the available box.
async function textFits(locator: Locator) {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  await expect
    .poll(
      () =>
        locator.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          return [...range.getClientRects()]
            .filter((r) => r.width > 0 && r.height > 0)
            .every(
              (r) =>
                r.left >= Math.max(0, box.left) - 2 &&
                r.right <= Math.min(innerWidth, box.right) + 2 &&
                r.top >= box.top - 2 &&
                r.bottom <= box.bottom + 2,
            );
        }),
      { message: "Text fits: " + (await locator.textContent()) },
    )
    .toBe(true);
}

async function expectStacked(fields: Locator) {
  const boxes = await fields.evaluateAll((elements) =>
    elements.map((el) => el.getBoundingClientRect().toJSON()).filter((box) => box.height > 0),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
}

async function expectClearLessonRow(row: Locator) {
  await expect(row).toHaveCSS("appearance", "none");
  await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
}

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"] as const) {
  test(
    role + " 홈, 시간표, 목록과 알림의 긴 글자와 버튼을 읽을 수 있다",
    async ({ page }) => {
      await fixture(page, role);
      await page.goto("/");
      const account = page.getByRole("button", { name: /계정 메뉴/ });
      await expect(account).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await textFits(account);
      const mobile = (page.viewportSize()?.width ?? 0) < 768;
      const metrics = page.locator(".studio-home-summary .home-metric");
      await expect(metrics).toHaveCount(role === "ADMIN" ? 3 : 4);
      if ((page.viewportSize()?.width ?? 0) < 1000) await expectStacked(metrics);
      await expect.poll(() => metrics.evaluateAll((buttons) =>
        buttons.every((button) => button.scrollWidth <= button.clientWidth + 1),
      )).toBe(true);
      await expect(page.locator(".studio-home-heading time")).toHaveAttribute("datetime", "2026-12-06");
      const art = page.locator(".studio-home-heading img");
      await expect(art).toBeInViewport({ ratio: 0.99 });
      await expect(art).toHaveJSProperty("naturalWidth", 720);
      const original = await art.getAttribute("src");
      await page.reload();
      await expect(art).toHaveJSProperty("naturalWidth", 720);
      await expect(art).not.toHaveAttribute("src", original!);
      await page.evaluate(() => document.fonts.ready);
      if (role === "MEMBER") {
        const reserved = page.locator(".home-reservation").first();
        await textFits(reserved.locator("h3"));
        await textFits(reserved.locator("time"));
        const pass = page.locator(".home-panel-pass");
        await expect(pass.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "65");
        await expectStacked(pass.locator(".home-pass-heading, .pass-usage, .home-pass-footer"));
        await textFits(pass.locator(".pass-usage-facts dd").first());
        const action = pass.getByRole("button", { name: "담당 강사 수업 보기" });
        await action.scrollIntoViewIfNeeded();
        await expect(action).toBeInViewport({ ratio: 0.95 });
        await action.click({ trial: true });
      }
      const homeLesson = page.locator(".studio-home-lessons .studio-lesson").first();
      await textFits(homeLesson.locator(".studio-lesson-copy strong"));
      await textFits(homeLesson.locator(".studio-teacher-name"));
      await expect(homeLesson.locator(".studio-teacher-name")).toBeInViewport();
      const withinPage = () =>
        expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(1);
      await withinPage();
      const menu = page
        .getByRole("navigation")
        .getByRole("button", {
          name: role === "ADMIN" ? /^수업 조회/ : /^수업$/,
        });
      if (!(await menu.isVisible()))
        await page.getByRole("button", { name: "메뉴 열기" }).click();
      await menu.click();
      await page.getByRole("tab", { name: "일간", exact: true }).click();
      if (role === "ADMIN") {
        const daily = page.getByRole("region", { name: "일간 수업 카드" });
        await expect(daily.locator(".week-cards-date")).toHaveCount(7);
        await textFits(daily.locator(".week-cards-title"));
        await textFits(daily.locator(".week-cards-teacher"));
        await expect(daily.locator(".week-cards-lesson")).toBeInViewport();
      } else {
        const agenda = page.locator(".studio-agenda");
        const weekdays = agenda.getByRole("group", { name: "요일 선택" }).getByRole("button");
        await expect(weekdays).toHaveCount(7);
        for (const day of await weekdays.all()) await expect(day).toHaveText(/^[월화수목금토일]\s*\d{1,2}$/);
        if (mobile) await expectStacked(agenda.locator(".studio-lesson-location").first().locator(":scope > span"));
        await expectClearLessonRow(agenda.locator(".studio-lesson").first());
        await textFits(agenda.locator(".studio-lesson-copy strong").first());
        await textFits(agenda.locator(".studio-teacher-name").first());
      }
      await withinPage();
      await page.getByRole("tab", { name: "목록", exact: true }).click();
      const first = page.locator(".studio-list-table tbody tr[data-selectable]").first();
      await textFits(first.getByText(title, { exact: true }));
      await textFits(first.locator(".studio-teacher-name"));
      if (mobile) await expectStacked(first.locator("td"));
      const stripe = first.locator("td").first();
      expect(await stripe.evaluate((el) => {
        const style = getComputedStyle(el, "::before");
        return style.content !== "none" && parseFloat(style.top) > 0 && parseFloat(style.bottom) > 0;
      })).toBe(true);
      await withinPage();
      await page.getByRole("button", { name: /알림함/ }).click();
      const notice = page.locator(".admin-notification-open").first();
      await textFits(notice.locator("strong"));
      await textFits(notice.locator(".admin-notification-message"));
      if (mobile) {
        const row = page.locator(".notification-inbox-table tbody tr").first();
        await expectStacked(row.locator("td"));
        await expect.poll(() => row.evaluate((element) => {
          const message = element.querySelector(".admin-notification-message")!.getBoundingClientRect();
          return Array.from(element.querySelectorAll("td")).slice(1).every(
            (cell) => cell.getBoundingClientRect().top >= message.bottom - 1,
          );
        })).toBe(true);
      }
      await withinPage();
      await notice.click();
      await expect(page.getByRole("dialog")).toContainText("이용권 5회 남음");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "닫기" })
        .click();
    },
  );
}

async function openMenuItem(page: Page, name: RegExp) {
  const button = page.getByRole("navigation").getByRole("button", { name }).first();
  if (!(await button.isVisible())) await page.getByRole("button", { name: "메뉴 열기" }).click();
  await button.click();
}

async function fitsWidth(targets: Locator) {
  await expect(targets.first()).toBeVisible();
  await expect.poll(() => targets.evaluateAll((items) =>
    items.filter((item) => item.scrollWidth > item.clientWidth + 1)
      .map((item) => item.className),
  )).toEqual([]);
}

test("관리자 회원 상태와 검색, 잔여 횟수를 좁은 화면에서도 확인한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /회원 관리/);
  const toolbar = page.locator(".directory-toolbar");
  const search = toolbar.getByRole("searchbox");
  await expect(toolbar.getByRole("tab", { name: /확인 필요.*342/ })).toBeVisible();
  await fitsWidth(toolbar.locator('[role="tablist"], [role="tab"]'));
  await fitsWidth(page.locator(".member-directory, .member-directory .table-container"));
  const rows = page.locator(".roster-table tbody tr");
  await expect(rows.locator('[data-pass-low="true"]')).toHaveText(["3회", "0회"]);
  await expect(rows.locator('[data-pass-low="false"]')).toHaveText("4회");
  await expect(rows.last()).toContainText("미확인");
  if ((page.viewportSize()?.width ?? 0) < 768) await expectStacked(rows.first().locator("td"));
  await rows.first().getByRole("button", { name: "회원 상세" }).click({ trial: true });
  const request = page.waitForRequest((request) =>
    new URL(request.url()).searchParams.get("keyword") === "서윤");
  await search.fill("서윤");
  await request;
  await toolbar.getByRole("tab", { name: /종료 회원/ }).click();
  await expect(search).toHaveValue("서윤");
  await expect(rows.first()).not.toContainText("2027-12-01");
});

test("회원 홈과 내 이용권에서 잔여 3회와 만료일을 표시한다", async ({ page }) => {
  await fixture(page, "MEMBER", 3);
  await page.goto("/");
  await expect(page.locator(".home-panel-pass .pass-usage")).toHaveAttribute("data-pass-low", "true");
  await openMenuItem(page, /내 이용권/);
  const pass = page.locator(".menu-pass-list .pass-usage").first();
  await expect(pass.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  await expect(pass).toHaveAttribute("data-pass-low", "true");
  await fitsWidth(page.locator(".menu-panel-pass, .pass-usage, .pass-usage-facts, .pass-usage dd"));
  const colors = await page.locator(".menu-pass-list .pass-usage").evaluateAll((cards) =>
    cards.map((card) => {
      const number = getComputedStyle(card.querySelector(".pass-usage-center strong")!).color;
      const arc = getComputedStyle(card.querySelector(".pass-usage-value")!).stroke;
      const [red, green, blue] = number.match(/\d+/g)!.map(Number);
      return {
        same: number === arc,
        red: red > Math.max(green, blue),
        green: green > Math.max(red, blue),
      };
    }),
  );
  expect(colors).toEqual([
    { same: true, red: true, green: false },
    { same: true, red: false, green: true },
  ]);
  await textFits(pass.getByText("2027-12-01"));
  await page.getByRole("button", { name: "이용권 상세", exact: true }).first().click({ trial: true });
});

test("강사 예약자 목록은 회원 정보와 이용권을 가로 스크롤 없이 표시한다", async ({ page }) => {
  await fixture(page, "INSTRUCTOR", 3);
  await page.goto("/");
  await page.locator(".studio-home-lessons .studio-lesson").first().click();
  const roster = page.locator(".instructor-roster-panel:visible").first();
  await expect(roster.locator('[data-pass-low="true"]')).toContainText("총 100회 중 3회 남음");
  await fitsWidth(roster.locator(".table-container, tbody td"));
  if ((page.viewportSize()?.width ?? 0) < 768) await expectStacked(roster.locator("tbody tr").first().locator("td"));
  await roster.getByRole("button", { name: "정보 보기" }).click({ trial: true });
});

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"] as const) {
  test(role + " 화면 모드 전환과 수업 카드 구분을 유지한다", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await fixture(page, role);
    await page.goto("/");
    const light = page.getByRole("button", { name: "화이트 모드" });
    const dark = page.getByRole("button", { name: "다크 모드" });
    const lessonRow = page.locator(".studio-home-lessons .studio-lesson").first();
    await expect(light).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveCSS("color-scheme", /light/);
    await expect(dark).toBeInViewport({ ratio: 0.98 });
    await expectClearLessonRow(lessonRow);
    const list = page.locator(".studio-home-lessons").first();
    await expect(list).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const stripe = lessonRow.locator(".studio-lesson-copy");
    await expect(stripe).toHaveCSS("border-left-color", "rgb(11, 44, 88)");
    await dark.click();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await page.reload();
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await expectClearLessonRow(lessonRow);
    await expect(list).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await textFits(lessonRow.locator("strong"));
    const marker = await stripe.evaluate((el) => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.fillStyle = getComputedStyle(el).borderLeftColor;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    });
    const [red, green, blue] = marker;
    expect(blue).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(red);
    expect(green).toBeGreaterThan(120);
    if (await page.evaluate(() => matchMedia("(max-width: 999px), (hover: none) and (pointer: coarse)").matches)) {
      await expect(lessonRow).toHaveCSS("border-top-width", "1px");
    }
    if ((page.viewportSize()?.width ?? 0) < 1000) {
      const cards = page.locator(".studio-home-summary .home-metric");
      const gap = await cards.evaluateAll(([first, second]) =>
        second.getBoundingClientRect().top - first.getBoundingClientRect().bottom,
      );
      expect(gap).toBeGreaterThanOrEqual(7);
    }
    await light.click();
    await expect(stripe).toHaveCSS("border-left-color", "rgb(11, 44, 88)");
    await expect(light).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveCSS("color-scheme", /light/);
    await lessonRow.click();
    await expect(page.locator(".studio-home-heading")).toHaveCount(0);
    await expect(page.locator("main").getByText(title, { exact: true }).first()).toBeVisible();
  });
}

for (const role of ["MEMBER", "INSTRUCTOR", "ADMIN"] as const) {
  test(role + " 주간 시간표에서 주 이동과 날짜별 수업 조회가 가능하다", async ({ page }) => {
    await fixture(page, role);
    const pass = { id: 1, passProduct: { name: "그룹 10회" }, totalCount: 10, remainingCount: 5 };
    const roster = [
      { id: 10, lesson, pass, member: { id: 1, name: "윤회원" }, status: "RESERVED" },
      { id: 11, lesson, pass, member: { id: 2, name: "김취소" }, status: "CANCELED" },
    ];
    const rosterPath = role === "INSTRUCTOR" ? "lessons/32/reservations" : "reservations";
    await page.route("**/v1/" + rosterPath + "?**", route => {
      if (role !== "INSTRUCTOR" && !new URL(route.request().url()).searchParams.has("lessonFrom"))
        return route.fallback();
      return route.fulfill({ json: {
        content: roster, pageInfo: { page: 1, size: 100, totalElements: 2, totalPages: 1 },
      } });
    });
    await page.goto("/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
    await openMenuItem(page, role === "ADMIN" ? /^수업 조회/ : /^수업$/);
    const tabs = page.getByRole("tablist", { name: "수업 보기 방식" });
    await expect(tabs.getByRole("tab")).toHaveText(["주간", "일간", "시간표", "목록"]);
    const cards = tabs.getByRole("tab", { name: "주간", exact: true });
    if (role === "ADMIN" && (page.viewportSize()?.width ?? 0) >= 1200)
      await expect(cards).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "일간", exact: true }).click();

    const legend = page.getByRole("region", { name: "강사별 시간표 색상" });
    await expect(legend.getByText(name)).toBeVisible();
    const swatch = legend.locator(".timetable-legend-swatch");
    const color = await swatch.evaluate(el => getComputedStyle(el).backgroundColor);
    if (role === "ADMIN") {
      const daily = page.getByRole("region", { name: "일간 수업 카드" });
      expect(await daily.locator(".week-cards-lesson").evaluate(el =>
        getComputedStyle(el, "::before").backgroundColor)).toBe(color);
    } else {
      await expect(page.locator(".studio-agenda .studio-lesson-copy")).toHaveCSS("border-left-color", color);
    }
    await cards.click();
    await expect(cards).toHaveAttribute("aria-selected", "true");
    const grid = page.getByRole("region", { name: "주간 수업 카드" });
    await expect(grid.locator(".week-cards-date")).toHaveCount(7);
    await expect(legend.getByText(name)).toBeVisible();
    await expect(swatch).toHaveCSS("background-color", color);
    const event = grid.locator(".week-cards-lesson");
    await expect(event).toBeVisible();
    await expect(event.locator(".week-cards-teacher")).toHaveText(name + " 강사");
    const members = event.locator(".week-cards-roster");
    if (role === "MEMBER") {
      await expect(members).toHaveCount(0);
    } else {
      await expect(members).toContainText("윤회원");
      await expect(members).not.toContainText("김취소");
    }
    const lessonTitle = event.getByText(title, { exact: true });
    await expect(lessonTitle).toBeVisible();
    await textFits(lessonTitle);
    const stripe = await event.evaluate(el => {
      const style = getComputedStyle(el, "::before");
      return [style.backgroundColor, style.width, style.borderRadius,
        style.getPropertyValue("--lesson-stripe-width").trim()];
    });
    // The weekly grid uses fractional CSS zoom. Engines round its computed stripe width.
    expect(stripe[0]).toBe(color);
    expect(stripe[3]).toBe("6px");
    expect(Math.round(parseFloat(stripe[1]))).toBe(6);
    expect(stripe[2]).toBe("0px");
    expect(await grid.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await button("다음 주").click();
    await expect(page.getByRole("heading", { name: /2026년 12월 7일/ })).toBeVisible();
    await expect(grid.locator(".week-cards-date:enabled")).toHaveCount(0);
    await expect(legend).toBeHidden();
    await button("이전 주").click();
    const day = button("2026-12-06 일요일 수업 1개");
    await expect(day).toHaveAttribute("aria-current", "date");
    await day.click();
    const daily = page.getByRole("region", { name: "일간 수업 카드" });
    await expect(daily.locator(".week-cards-lesson")).toHaveCount(1);
    await expect(daily.locator(".week-cards-summary")).not.toContainText(/(전체|테스트) 수업/);
    await expect(button("주간으로 돌아가기")).toBeVisible();
    await daily.getByRole("button", { name: new RegExp(title) }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName(title);
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await page.getByRole("tab", { name: "일간", exact: true }).click();
    await expect(role === "ADMIN" ? day : button("2026-12-06 일요일")).toHaveAttribute("aria-pressed", "true");
  });
}

test("주간 시간표는 다음 페이지의 수업과 전날 시작한 수업까지 표시하고 취소 수업은 제외한다", async ({ page, browserName }) => {
  // WebKit lays out 99 concurrent cards while loading both pages in this stress case.
  if (browserName === "webkit") test.setTimeout(60_000);
  await fixture(page, "ADMIN");
  const overnight = {
    ...lesson, id: 1000,
    startAt: "2026-11-29T14:30:00Z", endAt: "2026-11-29T15:30:00Z",
  };
  const last = {
    ...lesson, id: 1001, title: "토요일 수업",
    startAt: "2026-12-05T14:00:00Z", endAt: "2026-12-05T14:50:00Z",
  };
  await page.route("**/v1/lessons?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("from") !== "2026-11-28T15:00:00.000Z" ||
        params.get("to") !== "2026-12-06T15:00:00.000Z") return route.fallback();
    const current = Number(params.get("page") ?? 1);
    const content = current === 1
      ? [overnight, ...Array.from({ length: 99 }, (_, i) => ({ ...lesson, id: i + 1 }))]
      : [last, { ...last, id: 1002, status: "CANCELED" }];
    await route.fulfill({ json: {
      content, pageInfo: { page: current, size: 100, totalElements: 102, totalPages: 2 },
    } });
  });
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  // Wait for both pages to render before querying the accessible tab and day labels.
  const busyDay = page.locator('.week-cards-cell[data-date="2026-12-06"]');
  await expect(busyDay.locator(".week-cards-lesson:visible")).toHaveCount(99, {
    timeout: browserName === "webkit" ? 30_000 : undefined,
  });
  // The admin already opens on the week. Another click switches to expanded mode.
  await expect(page.getByRole("tab", { name: "주간", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: /11-30 월요일 수업 1개/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /12-06 일요일 수업 99개/ })).toBeEnabled();
  await page.getByRole("button", { name: /12-05 토요일 수업 1개/ }).click();
  await expect(page.getByRole("region", { name: "일간 수업 카드" })).toContainText("토요일 수업");
});

test("주간 시간표에 반시각과 정원 비율, 긴 수업명을 모두 표시하고 확대한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  const classes = [
    ["08:30", 1, "Private"],
    ["12:00", 2, "Duet"],
    ["12:30", 4, "Reformer Balance and Core"],
    ["20:30", 1, "PilatesReformerStrengthAndConditioning"],
  ] as const;
  const content = classes.map(([time, capacity, title], i) => {
    const startAt = "2026-12-06T" + time + ":00+09:00";
    return {
      ...lesson, id: i + 1, title, capacity, reservedCount: 0, startAt,
      endAt: new Date(Date.parse(startAt) + 50 * 60000).toISOString(),
    };
  }).reverse();
  await page.route("**/v1/lessons?**", route => route.fulfill({ json: {
    content, pageInfo: { page: 1, size: 100, totalElements: content.length, totalPages: 1 },
  }}));
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  const week = page.getByRole("tab", { name: "주간", exact: true });
  await expect(week).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.getByRole("button", { name: /기본 보기|크게 보기|조회 설정/ })).toHaveCount(0);
  const events = page.locator(".week-cards-lesson");
  await expect(events).toHaveCount(classes.length);
  const checkLessons = async () => {
    for (const [index, [time, capacity, title]] of classes.entries()) {
      const event = events.nth(index);
      await expect(event).toBeVisible();
      await expect(event.getByRole("button", { name: new RegExp(time) })).toBeVisible();
      const tick = page.locator(".week-cards-axis").getByText(time, { exact: true });
      await textFits(tick);
      const slot = event.locator("..");
      expect(Math.abs((await tick.boundingBox())!.y - (await slot.boundingBox())!.y)).toBeLessThan(2);
      for (const value of ["1:" + capacity, title]) {
        const field = event.getByText(value, { exact: true });
        await expect(field).toBeVisible();
        await textFits(field);
      }
    }
  };
  await expect(page.getByRole("button", { name: /큰 카드 보기|한눈에 보기/ })).toHaveCount(0);
  await expect(page.locator(".week-cards-axis span").first()).toHaveText("08:00");
  await expect(page.locator(".week-cards-axis span").last()).toHaveText("22:00");
  await checkLessons();
  await week.click();
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(page.locator(".week-cards-date:visible")).toHaveCount(7);
  await expect(page.locator(".week-cards-date b")).toHaveText(["30 월", "1 화", "2 수", "3 목", "4 금", "5 토", "6 일"]);
  await expect.poll(() => page.locator(".week-cards-calendar").evaluate(el =>
    el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  expect(await page.locator(".week-cards-grid").evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.split(" ").length,
  )).toBe(7);
  await checkLessons();
  await events.last().click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName(classes[3][2]);
  await page.keyboard.press("Escape");
  await week.click();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator(".week-cards-date:visible")).toHaveCount(7);
});

test("일간 수업 폭과 비율별 개수를 유지하고 카드에서만 연락처를 조회한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  const lessons = [
    { ...lesson, id: 1, capacity: 4, title: "Core", reservedCount: 2 },
    { ...lesson, id: 2, capacity: 1, title: "Chair", reservedCount: 0,
      instructor: { ...lesson.instructor, id: 41, name: "이지안" } },
    { ...lesson, id: 3, capacity: 2, title: "Mat", reservedCount: 0,
      instructor: { ...lesson.instructor, id: 42, name: "박하린" } },
    { ...lesson, id: 4, capacity: 4, title: "Barrel", reservedCount: 1,
      startAt: "2026-12-06T03:30:00Z", endAt: "2026-12-06T04:20:00Z" },
  ];
  const reservations = ["김봄", "이별", "박솔", "최취소"].map((name, i) => ({
    id: i + 1, member: { id: i + 1, name }, lesson: lessons[i === 2 ? 3 : 0],
    status: i === 3 ? "CANCELED" : "RESERVED",
  }));
  for (const [path, content] of [["lessons", lessons], ["reservations", reservations]] as const) {
    await page.route("**/v1/" + path + "?**", route => route.fulfill({ json: {
      content, pageInfo: { page: 1, size: 100, totalElements: content.length, totalPages: 1 },
    }}));
  }
  const lookups: string[] = [];
  await page.route(/\/v1\/members\/\d+$/, route => {
    const id = route.request().url().split("/").pop()!;
    lookups.push(id);
    return route.fulfill({ json: { id: Number(id), phoneNumber: "0100000000" + id } });
  });
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  await page.getByRole("tab", { name: "일간", exact: true }).click();
  const daily = page.getByRole("region", { name: "일간 수업 카드" });
  const cards = daily.locator(".week-cards-lesson");
  await expect(cards).toHaveCount(4);
  const widths = await cards.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  const summary = daily.locator(".ratio-summary").filter({ hasText: "1:4" });
  await expect(summary).toContainText("2개");
  await summary.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(daily.locator("button.ratio-summary")).toHaveCount(0);
  await expect(daily).not.toContainText("최취소");
  const group = daily.getByRole("button", { name: /김봄, 이별/ });
  await expect(group).toBeVisible();
  expect(lookups).toHaveLength(0);
  await group.click();
  const contacts = page.getByRole("dialog", { name: "예약 회원 연락처" });
  await expect(contacts.locator("a")).toHaveText(["010-0000-0001", "010-0000-0002"]);
  expect(lookups.sort()).toEqual(["1", "2"]);
});

test("시간표와 목록에서 정오 두 대 사용 후 12시 반에 세 대가 비는 것을 표시한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  const content = ["12:00", "12:30"].map((time, i) => {
    const startAt = "2026-12-06T" + time + ":00+09:00";
    return { ...lesson, id: i + 1, title: i ? "Chair" : "Mat", startAt,
      endAt: new Date(Date.parse(startAt) + 50 * 60000).toISOString(),
      instructor: { ...lesson.instructor, id: 40 + i } };
  });
  await page.route("**/v1/lessons?**", route => route.fulfill({ json: {
    content, pageInfo: { page: 1, size: 100, totalElements: 2, totalPages: 1 },
  }}));
  await page.route("**/v1/cardio-schedules?**", route => route.fulfill({ json: {
    assignments: ["BIKE", "CLIMB"].map((equipment, i) => ({
      equipment, lessonId: 1, reservationId: 100 + i,
      startAt: content[0].startAt, endAt: content[1].startAt,
    })),
  }}));
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  await page.getByRole("tab", { name: "시간표", exact: true }).click();
  await expect(page.locator(".timetable-event .zone-mini")).toHaveText(["1대 남음", "3대 남음"]);
  await page.getByRole("tab", { name: "목록", exact: true }).click();
  await expect(page.locator(".studio-list-table .cardio-status")).toHaveText(["1대 남음", "3대 남음"]);
  await expect(page.locator(".studio-list-table .zone-time")).toHaveText([
    "유산소존 12:00–12:30", "유산소존 12:30–13:00",
  ]);
});

test("동시 수업 세 개는 유산소 마감을 공유하고 각 화면에서 같은 기구를 표시한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  const content = ["Core", "Chair", "Mat"].map((title, i) => ({
    ...lesson, id: i + 1, title, capacity: [4, 1, 2][i], reservedCount: 1,
    instructor: { ...lesson.instructor, id: 40 + i, name: ["이수현", "김서윤", "박지안"][i] },
  }));
  await page.route("**/v1/lessons?**", route => route.fulfill({ json: {
    content, pageInfo: { page: 1, size: 100, totalElements: 3, totalPages: 1 },
  }}));
  await page.route("**/v1/cardio-schedules?**", route => route.fulfill({ json: {
    assignments: ["BIKE", "CLIMB", "TREADMILL"].map((equipment, i) => ({
      equipment, lessonId: content[i].id, reservationId: 100 + i,
      startAt: lesson.startAt, endAt: "2026-12-06T01:30:00Z",
    })),
  }}));
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  for (const tab of ["주간", "일간", "시간표"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    const rows = page.locator(tab === "시간표" ? ".triple-row" : ".week-cards-lesson");
    await expect(rows).toHaveCount(3);
    for (const [i, item] of content.entries()) {
      const row = rows.filter({ hasText: item.instructor.name });
      await expect(row.locator(".lesson-equipment img")).toHaveAttribute("alt", ["사이클", "클라이밋", "러닝머신"][i]);
    }
  }
  await expect(page.locator(".triple-head .zone-mini")).toHaveText(["마감"]);
  await page.locator(".triple-row").filter({ hasText: "김서윤" }).click();
  await expect(page.getByRole("dialog")).toContainText("Chair");
});

test("목록은 서울 날짜별로 묶고 같은 날 수업을 시간순으로 정렬한다", async ({ page }) => {
  await fixture(page, "ADMIN");
  const content = ["2026-12-05T23:00:00Z", "2026-12-05T13:00:00Z", "2026-12-05T03:30:00Z"].map((startAt, i) => ({
    ...lesson, id: i + 1, title: "Core " + i, startAt,
    endAt: new Date(Date.parse(startAt) + 50 * 60000).toISOString(),
  }));
  await page.route("**/v1/lessons?**", route => route.fulfill({ json: {
    content, pageInfo: { page: 1, size: 100, totalElements: 3, totalPages: 1 },
  }}));
  await page.goto("/");
  await expect(page.locator(".studio-home-heading")).toBeVisible();
  await openMenuItem(page, /^수업 조회/);
  await page.getByRole("tab", { name: "목록", exact: true }).click();
  const days = page.locator(".studio-list-table tbody");
  await expect(days.locator("time")).toHaveText(["12월 5일 토요일", "12월 6일 일요일"]);
  await expect(days.first().locator(".studio-list-time")).toHaveText(["12:30", "22:00"]);
  await expect(days.last().locator(".studio-list-time")).toHaveText(["08:00"]);
  expect(await days.last().locator("th").evaluate(el => parseFloat(getComputedStyle(el).paddingTop))).toBeGreaterThan(0);
});
