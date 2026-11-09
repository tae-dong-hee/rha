#!/usr/bin/env node
// 사용자 매뉴얼 생성 스크립트
// 1) 프론트엔드를 목업 모드(VITE_ENABLE_MOCKS=true)로 띄워 화면을 캡처하고 (images/)
// 2) src/*.html 원고를 A4 PDF로 변환한다 (pdf/)
//
// 사용법: node docs/manual/build.cjs [--capture-only | --pdf-only]
// 자세한 내용은 docs/manual/README.md 참고.

const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");

const loadPlaywright = () => {
  for (const name of [
    "playwright",
    "@playwright/test",
    path.join(__dirname, "../../e2e/node_modules/@playwright/test"),
  ]) {
    try {
      return require(name);
    } catch {}
  }
  throw new Error("Playwright를 찾을 수 없습니다. `cd e2e && npm ci` 후 다시 실행해 주세요.");
};
const { chromium, devices } = loadPlaywright();

const ROOT = __dirname;
const FRONTEND = path.join(ROOT, "../../frontend");
const IMAGES = path.join(ROOT, "images");
const PORT = Number(process.env.MANUAL_PORT ?? 5179);
const BASE_URL = process.env.MANUAL_BASE_URL ?? `http://localhost:${PORT}`;
// 목업 데이터 기준 시각 (frontend/src/mocks/admin/store.ts의 previewNow와 같아야 한다)
const PREVIEW_NOW = "2026-10-13T03:00:00Z";
const VIEWPORT = { width: 1440, height: 900 };

const MANUALS = [
  { src: "member.html", pdf: "R.HA_회원_사용자매뉴얼.pdf" },
  { src: "instructor.html", pdf: "R.HA_강사_사용자매뉴얼.pdf" },
  { src: "admin.html", pdf: "R.HA_관리자_사용자매뉴얼.pdf" },
];

// 목업 핸들러에 없는 '내 정보 조회'만 캡처용으로 응답한다.
const PROFILE = {
  id: 1,
  name: "홍길동",
  email: "demo@rha.example",
  role: "MEMBER",
  status: "ACTIVE",
  permissions: [],
  phoneNumber: "01012340001",
  birthDate: "1992-05-20",
  address: "서울특별시 마포구",
  createdAt: "2026-10-01T01:00:00Z",
  resignationDate: null,
};

const AUTH_CLIP = [".auth-brand", ".auth-card"];
const DIALOG = '[role="dialog"],[role="alertdialog"]';
const SUBMENU_PARENT = {
  "강사 목록": "강사 관리",
  "부재 관리": "강사 관리",
  "퇴사 관리": "강사 관리",
  "이용권 목록": "회원 이용권",
  "결제 내역": "회원 이용권",
  "정산 내역": "통계·정산",
  "운영 통계": "통계·정산",
  "매출 통계": "통계·정산",
  "운영 기본 설정": "스튜디오 설정",
  "이용권 상품": "스튜디오 설정",
  "수업 유형": "스튜디오 설정",
  룸: "스튜디오 설정",
};

const exact = (text) => new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);

async function waitForServer(url, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} 서버가 응답하지 않습니다.`);
}

async function startFrontend() {
  if (process.env.MANUAL_BASE_URL) return null;
  if (!fs.existsSync(path.join(FRONTEND, "node_modules"))) {
    throw new Error(
      "frontend/node_modules가 없습니다. `cd frontend && npm ci` 후 다시 실행해 주세요.",
    );
  }
  const child = spawn("npx", ["vite", "--port", String(PORT), "--strictPort"], {
    cwd: FRONTEND,
    env: { ...process.env, VITE_ENABLE_MOCKS: "true" },
    stdio: "ignore",
    detached: true,
  });
  await waitForServer(BASE_URL);
  return child;
}

class Session {
  constructor(browser, name, options = {}) {
    this.browser = browser;
    this.dir = path.join(IMAGES, name);
    this.options = options;
    fs.mkdirSync(this.dir, { recursive: true });
  }

  async open(role) {
    this.context = await this.browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      locale: "ko-KR",
      timezoneId: "Asia/Seoul",
      ...this.options,
    });
    await this.context.addInitScript((profile) => {
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = new URL(typeof input === "string" ? input : input.url, location.href);
        const method = (
          init?.method ?? (typeof input === "string" ? "GET" : input.method)
        ).toUpperCase();
        if (url.pathname.endsWith("/members/me") && method === "GET") {
          return Promise.resolve(
            new Response(JSON.stringify(profile), {
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        return original(input, init);
      };
    }, PROFILE);
    this.page = await this.context.newPage();
    await this.page.clock.setFixedTime(new Date(PREVIEW_NOW));
    // 이전 동작의 알림 토스트가 다음 캡처에 남지 않게 숨긴다.
    await this.page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "[data-sonner-toaster] { display: none !important; }";
        document.head.appendChild(style);
      });
    });
    this.page.on("pageerror", (error) => console.warn("  page error:", error.message));
    await this.page.goto(BASE_URL);
    await this.page.waitForLoadState("networkidle");
    if (!role) {
      // 로그인 화면의 개발용 미리보기 영역은 매뉴얼에 노출하지 않는다.
      await this.page.addStyleTag({
        content:
          ".auth-demo-account, .auth-preview-actions, .auth-demo-code { display: none !important; }",
      });
    } else {
      await this.page.getByRole("button", { name: `${role} 화면 열기` }).click();
      await this.settle();
    }
    return this.page;
  }

  async close() {
    await this.context.close();
  }

  async settle(ms = 700) {
    await this.page.waitForLoadState("networkidle").catch(() => {});
    await this.page.waitForTimeout(ms);
  }

  async nav(label) {
    const page = this.page;
    const parent = SUBMENU_PARENT[label];
    const sub = page
      .locator('[data-sidebar="menu-sub-button"]')
      .filter({ hasText: exact(label) })
      .first();
    if (parent && !(await sub.isVisible().catch(() => false))) {
      await page
        .locator('[data-sidebar="menu-button"]')
        .filter({ hasText: exact(parent) })
        .first()
        .click();
      await page.waitForTimeout(300);
    }
    const target = parent
      ? sub
      : page
          .locator('[data-sidebar="menu-button"]')
          .filter({ hasText: exact(label) })
          .first();
    await target.click();
    await this.settle();
  }

  button(name, scope) {
    return (scope ? this.page.locator(scope) : this.page).getByRole("button", { name }).first();
  }

  dialog() {
    return this.page.locator(DIALOG).last();
  }

  async click(name, scope) {
    await this.button(name, scope).click();
    await this.settle();
  }

  async closeDialog() {
    await this.page.keyboard.press("Escape");
    await this.settle(300);
  }

  // 화면 위에 번호가 붙은 강조 상자를 그린다. marks: [[locator, "1"], ...]
  async mark(marks) {
    for (const [locator, label] of marks) {
      const box = await locator.boundingBox({ timeout: 3000 }).catch(() => null);
      if (!box) {
        console.warn(`  강조 대상을 찾지 못했습니다: ${label}`);
        continue;
      }
      await this.page.evaluate(
        ({ box, label }) => {
          const pad = 4;
          const frame = document.createElement("div");
          frame.className = "__manual-mark";
          Object.assign(frame.style, {
            position: "fixed",
            left: `${box.x - pad}px`,
            top: `${box.y - pad}px`,
            width: `${box.width + pad * 2}px`,
            height: `${box.height + pad * 2}px`,
            border: "3px solid #e5484d",
            borderRadius: "10px",
            zIndex: 2147483646,
            pointerEvents: "none",
            boxSizing: "border-box",
          });
          if (label) {
            const badge = document.createElement("span");
            badge.textContent = label;
            Object.assign(badge.style, {
              position: "absolute",
              left: "-14px",
              top: "-14px",
              minWidth: "26px",
              height: "26px",
              padding: "0 6px",
              borderRadius: "13px",
              background: "#e5484d",
              color: "#fff",
              font: "700 15px/26px Pretendard, sans-serif",
              textAlign: "center",
              boxSizing: "border-box",
            });
            frame.appendChild(badge);
          }
          document.body.appendChild(frame);
        },
        { box, label },
      );
    }
  }

  // 여러 요소를 감싸는 영역(+여백)으로 자른다.
  async unionClip(selectors, pad = 28) {
    const boxes = [];
    for (const selector of selectors) {
      const box = await this.page
        .locator(selector)
        .first()
        .boundingBox({ timeout: 3000 })
        .catch(() => null);
      if (box) boxes.push(box);
    }
    if (!boxes.length) return undefined;
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
    const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
    const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: right - x, height: bottom - y };
  }

  async shot(name, { marks = [], fullPage = false, clip, clipTo, dialog = false } = {}) {
    await this.page.evaluate(() => window.scrollTo(0, 0));
    await this.mark(marks);
    if (dialog) clipTo = [DIALOG];
    if (clipTo) clip = await this.unionClip(clipTo);
    await this.page.waitForTimeout(150);
    const file = path.join(this.dir, `${name}.jpg`);
    await this.page.screenshot({ path: file, type: "jpeg", quality: 85, fullPage, clip });
    await this.page.evaluate(() =>
      document.querySelectorAll(".__manual-mark").forEach((el) => el.remove()),
    );
    console.log(`  ✓ ${path.relative(ROOT, file)}`);
  }
}

async function step(name, fn) {
  try {
    await fn();
  } catch (error) {
    console.error(`  ✗ ${name}: ${error.message.split("\n")[0]}`);
    process.exitCode = 1;
  }
}

// ───────────────────────── 공통(로그인·가입) ─────────────────────────
async function captureCommon(browser) {
  console.log("[공통]");
  const s = new Session(browser, "common");
  const page = await s.open();

  await step("login", async () => {
    await page.getByLabel("이메일").fill("demo@rha.example");
    await page.getByLabel("비밀번호").fill("RhaDemo123!");
    await s.shot("login", {
      clipTo: AUTH_CLIP,
      marks: [
        [page.getByLabel("이메일"), "1"],
        [page.getByLabel("비밀번호"), "2"],
        [s.button(exact("로그인")), "3"],
        [page.getByText("비밀번호를 잊으셨나요?"), "4"],
        [page.getByText("이메일 인증 후 회원가입"), "5"],
      ],
    });
  });

  await step("signup", async () => {
    await page.getByText("이메일 인증 후 회원가입").click();
    await s.settle();
    await page.getByLabel("이메일").fill("newmember@example.com");
    await s.shot("signup-email", {
      clipTo: AUTH_CLIP,
      marks: [
        [page.getByLabel("이메일"), "1"],
        [s.button("인증 코드 받기"), "2"],
      ],
    });
    await s.click("인증 코드 받기");
    await s.shot("signup-code", { clipTo: AUTH_CLIP });
    const code = (await page.locator(".auth-demo-code strong").textContent()).trim();
    await page.getByLabel("인증 코드").fill(code);
    await s.click("인증 코드 확인");
    await s.shot("signup-form", { clipTo: AUTH_CLIP, fullPage: true });
  });

  await step("reset", async () => {
    await page.goto(BASE_URL);
    await s.settle();
    await page.getByText("비밀번호를 잊으셨나요?").click();
    await s.settle();
    await page.getByLabel("이메일").fill("demo@rha.example");
    await s.shot("password-reset", {
      clipTo: AUTH_CLIP,
      marks: [
        [page.getByLabel("이메일"), "1"],
        [s.button("재설정 안내 요청"), "2"],
      ],
    });
  });
  await s.close();

  await step("mobile", async () => {
    const m = new Session(browser, "common", { ...devices["iPhone 13"], viewport: undefined });
    m.options = { ...devices["iPhone 13"] };
    const mp = await m.open("회원");
    await m.shot("mobile-home", { marks: [[m.button("메뉴 열기"), "1"]] });
    await m.click("메뉴 열기");
    await m.shot("mobile-menu");
    await m.close();
  });
}

// ───────────────────────── 회원 ─────────────────────────
async function captureMember(browser) {
  console.log("[회원]");
  const s = new Session(browser, "member");
  const page = await s.open("회원");
  const main = page.locator("main");

  await step("home", async () => {
    await s.shot("home", {
      marks: [
        [main.getByRole("button", { name: /^예약 완료/ }).first(), "1"],
        [main.getByRole("button", { name: /^보유 이용권/ }).first(), ""],
        [main.getByRole("button", { name: /^이용권 현재 잔여/ }).first(), ""],
        [main.getByRole("button", { name: /^전체 예약 내역/ }).first(), ""],
        [
          main
            .getByText("수업 목록", { exact: true })
            .first()
            .locator("xpath=ancestor::*[@data-slot='card'][1]"),
          "2",
        ],
        [
          main
            .getByText("내가 예약한 수업", { exact: true })
            .locator("xpath=ancestor::*[@data-slot='card'][1]"),
          "3",
        ],
        [
          main
            .getByText("사용 중인 이용권", { exact: true })
            .locator("xpath=ancestor::*[@data-slot='card'][1]"),
          "4",
        ],
      ],
    });
  });

  await step("header", async () => {
    await s.shot("header", {
      marks: [
        [page.locator('[data-sidebar="menu"]').first(), "1"],
        [s.button(/^알림/), "2"],
        [s.button(/계정 메뉴/), "3"],
      ],
    });
    await s.click(/계정 메뉴/);
    await s.shot("account-menu", {
      clip: { x: 760, y: 0, width: 680, height: 220 },
      marks: [[page.getByRole("menuitem", { name: "로그아웃" }), ""]],
    });
    await s.closeDialog();
  });

  await step("timetable", async () => {
    await s.nav("수업");
    await s.shot("timetable", {
      marks: [
        [page.getByRole("tablist").first(), "1"],
        [page.locator('[data-slot="month-picker"]'), "2"],
        [page.locator('main [role="combobox"]').nth(0), "3"],
        [page.locator('main [role="combobox"]').nth(1), ""],
        [page.locator('main [role="combobox"]').nth(2), ""],
        [page.locator('main [role="combobox"]').nth(3), ""],
        [s.button("이번주").locator("xpath=.."), "4"],
      ],
    });
  });

  await step("reserve", async () => {
    await s.click(/18:00\s*코어 밸런스/);
    await s.shot("timetable-selected", {
      marks: [
        [s.button(/18:00\s*코어 밸런스/), "1"],
        [s.button("수업 신청하기"), "2"],
      ],
    });
    await s.click("수업 신청하기");
    await s.shot("reserve-dialog", { dialog: true, marks: [[s.button("신청하기", DIALOG), ""]] });
    await s.click("신청하기", DIALOG);
    await s.shot("reserve-done", { marks: [[main.getByText("이미 신청한 수업입니다."), ""]] });
  });

  await step("list", async () => {
    await page.getByRole("tab", { name: "목록" }).click();
    await s.settle();
    await s.shot("lesson-list");
    await page.getByRole("tab", { name: "시간표" }).click();
    await s.settle();
  });

  await step("reservations", async () => {
    // 취소 마감 전 수업을 하나 더 예약해 '예약 취소' 버튼이 보이게 한다.
    await s.click(/10:00\s*오전 스트레칭/);
    await s.click("수업 신청하기");
    await s.click("신청하기", DIALOG);
    await s.nav("내 예약·출결");
    await s.shot("reservations", {
      marks: [
        [page.getByRole("tablist").first(), "1"],
        [s.button("예약 취소"), "2"],
      ],
    });
    await s.click("예약 취소");
    await s.shot("cancel-dialog", {
      dialog: true,
      marks: [[s.button("예약 취소하기", DIALOG), ""]],
    });
    await s.closeDialog();
    await s.click("리포머 그룹");
    await s.shot("reservation-detail");
  });

  await step("passes", async () => {
    await s.nav("내 이용권");
    await s.shot("passes", { marks: [[s.button("이용권 상세"), ""]] });
    await s.click("이용권 상세");
    await s.shot("pass-detail", { fullPage: true });
  });

  await step("notifications", async () => {
    await s.click(/^알림/);
    await s.shot("notifications", {
      marks: [
        [page.getByText("읽지 않은 알림만 보기").locator("xpath=.."), "1"],
        [s.button("모두 읽음 처리"), "2"],
      ],
    });
  });

  await step("account", async () => {
    await s.nav("내 계정");
    await s.shot("account", {
      marks: [
        [s.button("프로필 수정"), "1"],
        [s.button("비밀번호 변경"), "2"],
        [s.button("회원 탈퇴"), "3"],
      ],
    });
    await s.click("프로필 수정");
    await s.shot("profile-edit", { dialog: true });
    await s.closeDialog();
    await s.click("비밀번호 변경");
    await s.shot("password-change", { dialog: true });
    await s.closeDialog();
  });
  await s.close();
}

// ───────────────────────── 강사 ─────────────────────────
async function captureInstructor(browser) {
  console.log("[강사]");
  const s = new Session(browser, "instructor");
  const page = await s.open("강사");

  await step("home", async () => {
    await s.shot("home");
  });

  await step("timetable", async () => {
    await s.nav("수업");
    await s.click(/10:00\s*기구 필라테스/);
    await s.shot("timetable-selected", {
      marks: [
        [s.button(/10:00\s*기구 필라테스/), "1"],
        [s.button("수업 상세 보기"), "2"],
        [s.button("출결 처리"), "3"],
        [s.button("출결 정정"), "4"],
      ],
    });
    await page.getByRole("tab", { name: "목록" }).click();
    await s.settle();
    await s.shot("lesson-list");
    await page.getByRole("tab", { name: "시간표" }).click();
    await s.settle();
  });

  await step("attendance", async () => {
    await s.click(/10:00\s*기구 필라테스/);
    await s.click("출결 처리");
    await s.shot("attendance-dialog", {
      dialog: true,
      marks: [[s.button("출결 저장", DIALOG), ""]],
    });
    await s.closeDialog();
    await s.click("정보 보기");
    await s.shot("member-info", { dialog: true });
    await s.closeDialog();
  });

  await step("lesson detail", async () => {
    await s.click("수업 상세 보기");
    await s.shot("lesson-detail", { fullPage: true });
  });

  await step("absences", async () => {
    await s.nav("부재 신청");
    await s.shot("absences", {
      marks: [
        [s.button("부재 신청하기"), "1"],
        [s.button("상세 보기"), "2"],
        [s.button("신청 철회"), "3"],
      ],
    });
    await s.click("부재 신청하기");
    await s.shot("absence-dialog", { dialog: true });
    await s.closeDialog();
  });
  await s.close();
}

// ───────────────────────── 관리자 ─────────────────────────
async function captureAdmin(browser) {
  console.log("[관리자]");
  const s = new Session(browser, "admin");
  const page = await s.open("관리자");

  await step("home", async () => {
    await s.shot("home", { marks: [[page.locator('[data-sidebar="menu"]').first(), ""]] });
  });

  await step("lessons", async () => {
    await s.nav("수업 조회·관리");
    await s.click(/18:00\s*코어 밸런스/);
    await s.shot("lessons", {
      marks: [
        [s.button("시간표 편집"), "1"],
        [s.button(/18:00\s*코어 밸런스/), "2"],
        [s.button("수업 상세 보기"), "3"],
      ],
    });
    await s.click("수업 상세 보기");
    await s.shot("lesson-detail", { fullPage: true });
    await s.nav("수업 조회·관리");
    await s.click("시간표 편집");
    await s.shot("timetable-edit", {
      marks: [
        [s.button("수업 추가"), "1"],
        [s.button("편집 완료"), "2"],
      ],
    });
    await s.click("수업 추가");
    await s.shot("lesson-create", { fullPage: true });
  });

  await step("members", async () => {
    await s.nav("회원 관리");
    await s.shot("members", {
      marks: [
        [page.getByLabel("이름·이메일 검색"), "1"],
        [s.button("상세 보기"), "2"],
      ],
    });
    await s.click("상세 보기");
    await s.shot("member-detail", {
      marks: [
        [s.button("정보 수정"), "1"],
        [s.button("상태 변경"), "2"],
        [page.getByRole("tablist").first(), "3"],
        [s.button("이용권 발급·재등록"), "4"],
      ],
    });
  });

  await step("instructors", async () => {
    await s.nav("강사 목록");
    await s.shot("instructors", {
      marks: [
        [s.button("강사 등록"), "1"],
        [s.button("수당 기준"), "2"],
        [s.button("정산 내역"), "3"],
      ],
    });
    await s.click("강사 등록");
    await s.shot("instructor-register", { dialog: true });
    await s.closeDialog();
  });

  await step("absences", async () => {
    await s.nav("부재 관리");
    await s.shot("absences");
    await s.click("상세 보기");
    await s.shot("absence-detail", {
      marks: [
        [s.button("수업 조정"), "1"],
        [s.button("부재 승인"), "2"],
        [s.button("부재 반려"), "3"],
      ],
    });
  });

  await step("resignations", async () => {
    await s.nav("퇴사 관리");
    await s.shot("resignations", {
      marks: [[page.locator("main button", { hasText: exact("관리") }).first(), ""]],
    });
  });

  await step("passes", async () => {
    await s.nav("이용권 목록");
    await s.shot("passes", {
      marks: [
        [s.button("이용권 발급·재등록"), "1"],
        [s.button("상세 보기"), "2"],
      ],
    });
    await s.click("이용권 발급·재등록");
    await s.shot("pass-issue", { dialog: true });
    await s.closeDialog();
    await s.click("상세 보기");
    await s.shot("pass-detail", {
      fullPage: true,
      marks: [
        [s.button("횟수·기간·강사 조정"), "1"],
        [s.button("만료 처리"), "2"],
        [s.button("환불 처리"), "3"],
        [s.button("결제 기록"), "4"],
      ],
    });
    await s.nav("결제 내역");
    await s.shot("payments");
  });

  await step("reports", async () => {
    await s.nav("정산 내역");
    await s.shot("settlements", {
      marks: [
        [s.button("정산 계산"), "1"],
        [s.button("상세 보기"), "2"],
      ],
    });
    await s.click("정산 계산");
    await s.shot("settlement-create");
    await s.nav("정산 내역");
    await s.click("상세 보기");
    await s.shot("settlement-detail", { fullPage: true });
    await s.nav("운영 통계");
    await s.shot("statistics", { fullPage: true });
    await s.nav("매출 통계");
    await s.shot("sales-statistics", { fullPage: true });
  });

  await step("activity", async () => {
    await s.nav("활동 이력");
    await s.shot("activity-logs", { marks: [[s.button("변경 내역"), ""]] });
  });

  await step("settings", async () => {
    await s.nav("운영 기본 설정");
    await s.shot("settings", { fullPage: true });
    await s.nav("이용권 상품");
    await s.shot("products", { marks: [[s.button("상품 등록"), ""]] });
    await s.click("상품 등록");
    await s.shot("product-register", { dialog: true });
    await s.closeDialog();
    await s.nav("수업 유형");
    await s.shot("lesson-types");
    await s.nav("룸");
    await s.shot("rooms");
  });
  await s.close();
}

async function capture() {
  const server = await startFrontend();
  const browser = await chromium.launch();
  try {
    await captureCommon(browser);
    await captureMember(browser);
    await captureInstructor(browser);
    await captureAdmin(browser);
  } finally {
    await browser.close();
    if (server) process.kill(-server.pid);
  }
}

async function renderPdf() {
  const outDir = path.join(ROOT, "pdf");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const manual of MANUALS) {
      const page = await browser.newPage();
      await page.goto(`file://${path.join(ROOT, "src", manual.src)}`);
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      const out = path.join(outDir, manual.pdf);
      await page.pdf({
        path: out,
        format: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate:
          '<div style="width:100%;font-size:8px;color:#8a8f8c;text-align:center;font-family:sans-serif"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
        margin: { top: "16mm", bottom: "18mm", left: "16mm", right: "16mm" },
      });
      await page.close();
      console.log(`  ✓ ${path.relative(ROOT, out)}`);
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  const args = new Set(process.argv.slice(2));
  if (!args.has("--pdf-only")) await capture();
  if (!args.has("--capture-only")) {
    console.log("[PDF]");
    await renderPdf();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
