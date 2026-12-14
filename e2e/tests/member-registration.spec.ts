import { expect, test, type Page } from "@playwright/test";

const phone = "01012345678";
type Group = "CURRENT" | "UNKNOWN" | "ENDED";
type Entry = {
  saleId: null;
  product: string;
  totalCount: number;
  remainingCount?: number;
  endDate?: string;
  ended: boolean;
};
type Registration = { name: string; phone: string; pass?: Entry };

async function openRegistration(page: Page) {
  const writes: Registration[] = [];
  let saved: Registration | undefined;
  let group: Group = "UNKNOWN";
  const empty = {
    content: [],
    pageInfo: { page: 1, size: 25, totalPages: 0, totalElements: 0 },
  };
  await page.route("**/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice(4);
    if (path === "member-directory" && req.method() === "POST") {
      const input: Registration = req.postDataJSON();
      writes.push(input);
      if (saved) {
        return route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          json: {
            status: 409,
            title: "Conflict",
            code: "DIRECTORY_PHONE_EXISTS",
            detail: "이미 등록된 전화번호입니다. 기존 회원을 확인해 주세요.",
          },
        });
      }
      saved = input;
      group = !saved.pass ? "UNKNOWN" : saved.pass.ended ? "ENDED" : "CURRENT";
      return route.fulfill({ status: 201, json: { historicalId: 5, group } });
    }
    if (path === "member-directory") {
      const counts = { UNKNOWN: 0, CURRENT: 0, ENDED: 0 };
      if (saved) counts[group] = 1;
      const content =
        saved && group === url.searchParams.get("group")
          ? [
              {
                id: -5,
                historicalId: 5,
                memberId: null,
                name: saved.name,
                phone: saved.phone,
                email: null,
                saleCount: 0,
                entriesConfirmed: !!saved.pass,
                manuallyGrouped: false,
                manualProduct: saved.pass?.product,
                manualTotalCount: saved.pass?.totalCount,
                remainingCount: saved.pass
                  ? (saved.pass.remainingCount ?? 0)
                  : null,
                endDate: saved.pass?.endDate ?? null,
              },
            ]
          : [];
      return route.fulfill({
        json: {
          counts,
          content,
          pageInfo: {
            ...empty.pageInfo,
            totalElements: content.length,
            totalPages: content.length,
          },
        },
      });
    }
    if (path === "historical-members/5/pass-entries") {
      return route.fulfill({
        json: {
          revision: 1,
          entries: [
            {
              category: "",
              status: "",
              amount: null,
              excluded: false,
              paidAt: null,
              product: "기존 이용권",
              totalCount: null,
              remainingCount: null,
              endDate: null,
              saleId: null,
              ended: false,
              ...saved?.pass,
            },
          ],
        },
      });
    }
    const data: Record<string, unknown> = {
      "auth/refresh": { accessToken: "fixture" },
      "members/me": { id: 1, name: "관리자", role: "ADMIN" },
      "notifications/unread-count": { unreadCount: 0 },
      "pass-products": {
        content: [{ id: 1, name: "개인 레슨", totalCount: 20 }],
        pageInfo: { page: 1, size: 100, totalElements: 1, totalPages: 1 },
      },
    };
    return route.fulfill({ json: data[path] ?? empty });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /계정 메뉴/ })).toBeVisible();
  const menu = page
    .getByRole("navigation")
    .getByRole("button", { name: /회원 관리/ })
    .first();
  if (!(await menu.isVisible()))
    await page.getByRole("button", { name: "메뉴 열기" }).click();
  await menu.click();
  const dialog = page.locator(".menu-dialog");
  const open = async () => {
    await page.getByRole("button", { name: "회원 등록", exact: true }).click();
    await dialog.getByLabel("이름", { exact: true }).fill("예시 회원");
    await dialog.getByLabel("전화번호").fill("010-1234-5678");
  };
  await open();
  const submit = dialog.getByRole("button", { name: "회원 등록", exact: true });
  return { writes, dialog, open, submit };
}

test("이용권 선택과 횟수 확인 후 등록하고 다시 연다", async ({ page }) => {
  const { writes, dialog, submit } = await openRegistration(page);
  const total = dialog.getByLabel("총 횟수");
  const remaining = dialog.getByLabel("남은 횟수", { exact: true });
  await dialog.locator("#manual-product").click();
  await page.getByRole("option", { name: /개인 레슨/ }).click();
  await expect(total).toHaveValue("20");
  await expect(remaining).toHaveValue("20");
  await remaining.fill("21");
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "남은 횟수가 총 횟수를 넘을 수 없습니다",
  );
  expect(writes).toEqual([]);
  await remaining.fill("7");
  await expect(dialog).toContainText("총 20회 중 13회 사용");
  await dialog.locator('[data-slot="date-picker"]').click();
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([
    {
      name: "예시 회원",
      phone,
      pass: {
        product: "개인 레슨",
        totalCount: 20,
        remainingCount: 7,
        ended: false,
        saleId: null,
        endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      },
    },
  ]);
  await expect(page.getByText("개인 레슨 / 총 20회").first()).toBeVisible();
  await page.getByRole("button", { name: "이용권 수정" }).first().click();
  await expect(dialog.getByLabel("이용권 이름")).toHaveValue("개인 레슨");
  await expect(remaining).toHaveValue("7");
  await total.fill("24");
  await expect(remaining).toHaveValue("7");
  await expect(dialog).toContainText("총 24회 중 17회 사용");
});

test("직접 입력한 이용권은 이용 종료 체크만으로 종료 회원이 된다", async ({
  page,
}) => {
  const { writes, dialog, submit } = await openRegistration(page);
  await dialog.getByRole("button", { name: "직접 입력" }).click();
  await dialog.getByLabel("이용권 이름").fill("그룹 수업");
  await dialog.getByLabel("총 횟수").fill("12");
  await expect(dialog.getByLabel("남은 횟수", { exact: true })).toHaveValue(
    "12",
  );
  await dialog.getByRole("checkbox", { name: "이용 종료" }).click();
  await expect(dialog.getByLabel("남은 횟수", { exact: true })).toBeDisabled();
  await expect(dialog.locator('[data-slot="date-picker"]')).toHaveCount(0);
  await submit.click();
  await expect(page.getByRole("tab", { name: /종료 회원/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(writes).toEqual([
    {
      name: "예시 회원",
      phone,
      pass: {
        saleId: null,
        product: "그룹 수업",
        totalCount: 12,
        ended: true,
      },
    },
  ]);
});

test("이름과 전화번호만 등록하고 중복 번호로 기존 회원을 찾는다", async ({
  page,
}) => {
  const { writes, dialog, open, submit } = await openRegistration(page);
  await submit.click();
  await expect(page.getByRole("tab", { name: /확인 필요/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(writes).toEqual([{ name: "예시 회원", phone }]);
  await open();
  await dialog.getByLabel("이름", { exact: true }).fill("다른 이름");
  await submit.click();
  await expect(dialog).toContainText("이미 등록된 전화번호입니다");
  await dialog.getByRole("button", { name: "기존 회원 보기" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue(phone);
  await expect(
    page.getByText("예시 회원", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "이용권 입력" }).first().click();
  await expect(dialog.getByLabel("총 횟수")).toHaveValue("");
});
