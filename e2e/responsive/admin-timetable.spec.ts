import { expect, test, type Page } from "@playwright/test";

const classes = [
  {
    title: "리포머 그룹 기초",
    teacher: "이서윤알렉산드라",
    members: [
      "김봄",
      "이하늘",
      "박가을",
      "서지우",
      "오은별",
      "한지민",
      "송나래",
      "정예진",
      "최다니엘알렉산더",
      "장유리",
      "배소라",
      "강푸른하늘",
    ],
  },
  {
    title: "체어 밸런스",
    teacher: "김마리아엘리자베스",
    members: ["이유진", "오다온", "한윤슬"],
  },
  {
    title: "개인 기구 레슨",
    teacher: "박도현Alexander",
    members: ["최서연마리안느"],
  },
];

const lessons = classes.map(({ title, teacher, members }, index) => ({
  id: 811 + index,
  title,
  instructor: { id: [101, 107, 103][index], name: teacher },
  room: { id: index + 1, name: "기구 " + (index + 1) + "실" },
  lessonType: { id: 1, name: "필라테스", code: "PILATES" },
  startAt: "2026-12-06T01:00:00Z",
  endAt: "2026-12-06T01:50:00Z",
  status: "PUBLISHED",
  capacity: 12,
  reservedCount: members.length,
}));

const reservations = classes.flatMap(({ members }, i) =>
  members.map((name, j) => ({
    id: lessons[i].id * 100 + j,
    lesson: lessons[i],
    member: { id: 100 * i + j + 1, name },
    pass: { id: 1, name: "기구 이용권" },
    status: "RESERVED",
    createdAt: "2026-12-01T00:00:00Z",
  })),
);
reservations.push({
  ...reservations[0],
  id: 99999,
  status: "CANCELED",
  member: { id: 501, name: "취소검증회원" },
});

async function serveFixtures(page: Page) {
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/v1/")[1];
    const pageNumber = Number(url.searchParams.get("page") ?? "1");
    function paged(
      content: unknown[],
      totalPages = 1,
      totalElements = content.length,
    ) {
      return {
        content,
        pageInfo: { page: pageNumber, size: 100, totalPages, totalElements },
      };
    }
    let json: unknown = paged([]);
    if (path === "auth/refresh") json = { accessToken: "test-session" };
    if (path === "members/me") json = { id: 40, name: "관리자", role: "ADMIN" };
    if (path === "notifications/unread-count") json = { unreadCount: 0 };
    if (path === "lessons") json = paged(lessons);
    if (path === "reservations") {
      const content =
        pageNumber === 1 ? reservations.slice(0, 6) : reservations.slice(6);
      json = paged(content, 2, reservations.length);
    }
    for (const lesson of lessons) {
      if (path === "lessons/" + lesson.id) json = lesson;
      if (path === "lessons/" + lesson.id + "/reservations") {
        json = paged(reservations.filter((r) => r.lesson.id === lesson.id));
      }
    }
    await route.fulfill({ json });
  });
}

// Check painted text fragments, including wrapped lines. textContent alone also passes for clipped names.
function namesFit(row: Element) {
  const bounds = row.getBoundingClientRect();
  const cells = row.querySelectorAll(
    ".admin-class-teacher, .admin-class-roster strong",
  );
  if (
    cells.length !== 2 ||
    bounds.left < -1 ||
    bounds.right > window.innerWidth + 1
  )
    return false;
  const fragments = Array.from(cells, (cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    return Array.from(range.getClientRects()).filter((r) => r.width > 0);
  });
  for (const [index, rects] of fragments.entries()) {
    const box = cells[index].getBoundingClientRect();
    if (
      !rects.length ||
      rects.some(
        (r) =>
          r.left < Math.max(bounds.left, box.left) - 2 ||
          r.right > Math.min(bounds.right, box.right) + 2 ||
          r.top < Math.max(bounds.top, box.top) - 2 ||
          r.bottom > Math.min(bounds.bottom, box.bottom) + 2,
      )
    )
      return false;
  }
  return !fragments[0].some((a) =>
    fragments[1].some(
      (b) =>
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1,
    ),
  );
}

async function openTimetable(page: Page) {
  await serveFixtures(page);
  await page.clock.setFixedTime(new Date("2026-12-06T08:00:00+09:00"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const menu = page.getByRole("button", { name: /수업 조회/ });
  if (!(await menu.isVisible()))
    await page.getByRole("button", { name: "메뉴 열기" }).click();
  await menu.click();
}

test("동시 수업의 강사와 예약 회원이 잘리지 않고 상세 명단과 일치한다", async ({
  page,
}) => {
  await openTimetable(page);
  const week = page.getByRole("region", { name: "관리자 주간 시간표" });
  const showRoster = page.getByRole("button", { name: "예약 명단 보기" });
  await showRoster.click();
  const rows = week.locator(".admin-schedule-row");
  await expect(rows).toHaveCount(classes.length);
  await page.evaluate(() => document.fonts.ready);
  await expect(week.getByText("동시 진행", { exact: true })).toHaveCount(
    classes.length,
  );
  const colors = new Set<string>();
  for (const lesson of classes) {
    if (!(await week.isVisible())) await showRoster.click();
    const row = rows.filter({ hasText: lesson.title });
    await expect(row.locator(".admin-class-time b")).toHaveText("10:00");
    await expect(row.locator(".admin-class-teacher")).toHaveText(
      lesson.teacher,
    );
    await expect(row.locator(".admin-class-roster strong")).toHaveText(
      lesson.members.join(", "),
    );
    expect(await row.evaluate(namesFit), lesson.title).toBe(true);
    colors.add(
      await row
        .locator(".admin-class-teacher i")
        .evaluate((dot) => getComputedStyle(dot).backgroundColor),
    );
    await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "true");
    await week.getByRole("button", { name: "수업 상세 보기" }).click();
    await expect(
      page.getByRole("heading", { name: lesson.title, exact: true }).first(),
    ).toBeVisible();
    const roster = page.locator(".admin-lesson-roster");
    for (const member of lesson.members)
      await expect(
        roster.getByText(member, { exact: true }).first(),
      ).toBeVisible();
    for (const other of classes.filter((c) => c !== lesson)) {
      await expect(
        roster.getByText(other.members[0], { exact: true }),
      ).toHaveCount(0);
    }
    await page.getByRole("button", { name: "목록으로", exact: true }).click();
  }
  expect(colors.size).toBe(classes.length);
});

test("시간표와 목록 조회 설정에서 모든 필터를 열 수 있다", async ({ page }) => {
  await openTimetable(page);
  for (const tab of ["시간표", "목록"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.getByRole("button", { name: "조회 설정", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "시간표 조회 설정" });
    const controls = dialog.getByRole("combobox");
    await expect(controls).toHaveCount(4);
    for (const control of await controls.all()) {
      await control.scrollIntoViewIfNeeded();
      expect(
        await control.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const clip = el
            .closest(".menu-dialog-content")!
            .getBoundingClientRect();
          return (
            r.left >= Math.max(0, clip.left) &&
            r.right <= Math.min(innerWidth, clip.right) + 1
          );
        }),
      ).toBe(true);
      await control.click();
      await page.getByRole("option").first().click();
    }
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
});

test("취소 이력이 있어도 같은 수업에 이미 예약한 회원은 다시 복원할 수 없다", async ({
  page,
}) => {
  await openTimetable(page);
  const booking = reservations[0];
  const history = {
    ...booking,
    id: 99888,
    status: "CANCELED",
    cancellationReview: "CONFIRMED",
  };
  // Only the historical record appears on this roster page.
  await page.route("**/v1/lessons/811/reservations?**", (route) =>
    route.fulfill({
      json: {
        content: [history],
        pageInfo: { page: 1, size: 1, totalElements: 2, totalPages: 2 },
      },
    }),
  );
  await page.route("**/v1/reservations?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (
      params.get("memberId") !== String(booking.member.id) ||
      params.get("lessonId") !== "811" ||
      params.get("status") !== "RESERVED"
    )
      return route.fallback();
    return route.fulfill({
      json: {
        content: [booking],
        pageInfo: { page: 1, size: 1, totalElements: 1, totalPages: 1 },
      },
    });
  });
  await page.getByRole("button", { name: "예약 명단 보기" }).click();
  const week = page.getByRole("region", { name: "관리자 주간 시간표" });
  await week
    .locator(".admin-schedule-row")
    .filter({ hasText: booking.lesson.title })
    .click();
  await week.getByRole("button", { name: "수업 상세 보기" }).click();
  const roster = page.locator(".admin-lesson-roster");
  await expect(roster.getByText("취소 확정", { exact: true })).toBeVisible();
  await expect(roster.getByText("이미 예약 중", { exact: true })).toBeVisible();
  await expect(roster.getByRole("button", { name: "예약 복원" })).toHaveCount(
    0,
  );
});

async function openBooking(page: Page, initial: "NO_SHOW" | "RESERVED") {
  await openTimetable(page);
  if (initial === "NO_SHOW")
    await page.clock.setFixedTime(new Date("2026-12-06T10:15:00+09:00"));
  const booking = {
    ...reservations[0],
    status: String(initial),
    pass: { id: 1, remainingCount: 3, totalCount: 10 },
    cancellationReview: "",
    cancellationCredit: 0,
  };
  await page.route("**/v1/lessons/811/reservations?**", (route) => {
    const status = new URL(route.request().url()).searchParams.get("status");
    const content = !status || status === booking.status ? [booking] : [];
    return route.fulfill({
      json: {
        content,
        pageInfo: {
          page: 1,
          size: 10,
          totalElements: content.length,
          totalPages: 1,
        },
      },
    });
  });
  await page.route("**/v1/reservations?**", (route) => {
    if (!new URL(route.request().url()).searchParams.has("memberId"))
      return route.fallback();
    return route.fulfill({
      json: {
        content: [],
        pageInfo: { page: 1, size: 1, totalElements: 0, totalPages: 0 },
      },
    });
  });
  const requests: string[] = [];
  await page.route("**/v1/reservations/" + booking.id + "/*", (route) => {
    const request = route.request();
    const data = request.postDataJSON();
    const endpoint = new URL(request.url()).pathname.split("/").pop();
    requests.push(
      [
        request.method(),
        endpoint,
        data.status ?? data.decision ?? data.reason,
      ].join(" "),
    );
    const restoring = data.decision === "RESTORE";
    booking.status = restoring ? "RESERVED" : "CANCELED";
    booking.cancellationReview = restoring ? "RESTORED" : "CONFIRMED";
    booking.cancellationCredit = 1;
    booking.pass.remainingCount += restoring ? -1 : 1;
    return route.fulfill({ json: booking });
  });
  await page.getByRole("button", { name: "예약 명단 보기" }).click();
  const week = page.getByRole("region", { name: "관리자 주간 시간표" });
  await week
    .locator(".admin-schedule-row")
    .filter({ hasText: booking.lesson.title })
    .click();
  await week.getByRole("button", { name: "수업 상세 보기" }).click();
  const roster = page.locator(".admin-lesson-roster");
  const row = roster.getByRole("row").filter({ hasText: booking.member.name });
  return { roster, row, requests };
}

test("출결 정정에서 노쇼를 취소하면 반환 횟수를 안내하고 출결 집계를 갱신한다", async ({
  page,
}) => {
  const { roster, row, requests } = await openBooking(page, "NO_SHOW");
  await expect(roster.locator(".reservation-summary")).toContainText(
    /노쇼\s*1명/,
  );
  await row.getByRole("button", { name: "출결 정정" }).click();
  const dialog = page.getByRole("dialog", { name: "출결 정정" });
  await expect(
    dialog.getByRole("button", { name: "출결 저장" }),
  ).toBeDisabled();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "예약 취소" }).click();
  await expect(dialog).toContainText("3회 → 4회");
  await expect(dialog).toContainText("복원할 수 없습니다");
  await dialog.getByRole("button", { name: "예약 취소 확정" }).click();
  await expect(row).toContainText("취소 확정");
  await expect(
    row.getByRole("button", { name: /출결 정정|예약 복원/ }),
  ).toHaveCount(0);
  await expect(roster.locator(".reservation-summary")).toContainText(
    /노쇼\s*0명/,
  );
  expect(requests).toEqual(["PUT attendance CANCELED"]);
});

test("관리자 직접 취소 후 같은 예약을 복원하면 반환한 횟수만 다시 차감한다", async ({
  page,
}) => {
  const { row, requests } = await openBooking(page, "RESERVED");
  const dialog = page.getByRole("dialog");
  await row.getByRole("button", { name: "예약 취소" }).click();
  await expect(dialog).toContainText("3회 → 4회");
  await dialog.getByLabel("취소 사유").fill("일정 변경");
  await dialog.getByRole("button", { name: "예약 취소" }).click();
  await row.getByRole("button", { name: "예약 복원" }).click();
  await expect(dialog).toContainText("4회 → 3회");
  await dialog.getByRole("button", { name: "예약 복원" }).click();
  await expect(row).toContainText("예약 완료 (복원)");
  expect(requests).toEqual([
    "POST cancellations 일정 변경",
    "POST cancellation-review RESTORE",
  ]);
});
