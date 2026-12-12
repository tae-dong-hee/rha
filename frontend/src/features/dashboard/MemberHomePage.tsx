import { isLowBalance } from "@/components/ui/PassBalance";
import { CalendarCheck, ChartPie, ChevronRight, History, Ticket, type LucideIcon } from "lucide-react";
import { HomeMetric, StudioHomeHeading } from "./StudioHome";
import { useState, type ReactNode } from "react";
import { cva } from "class-variance-authority";
import type { Screen } from "@/app/routes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useGetLessons, useGetMyReservations } from "@/api/generated/api";
import { StudioLessonRow } from "../timetable/StudioLessonRow";
import { fallbackInstructorColor } from "../instructor/colors";
import { currentTime } from "@/api/runtime";
import { useAllMyPasses } from "@/features/admin/queries";
import { seoulDate, seoulTime } from "./model";
import { HOME_LESSON_LIMIT, homeLessonStatus, upcomingLessons } from "./homeLessons";
import { dateInSeoul } from "@/features/timetable/model";
import { PassUsage } from "@/features/member/PassUsage";
import { passUsage } from "@/features/member/pages/PassesPage";
import { nextPass } from "@/features/member/nextPass";
import "./member-home.css";

const weekdayFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  weekday: "short",
});

const panelVariants = cva("home-panel", {
  variants: {
    variant: {
      public: "home-panel-public",
      reservations: "home-panel-reservations",
      pass: "home-panel-pass",
    },
  },
});

function HomePanel({
  title,
  action,
  children,
  variant,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  variant: "public" | "reservations" | "pass";
}) {
  return (
    <Card
      size="sm"
      className={panelVariants({ variant })}
    >
      <CardHeader className="home-panel-heading">
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function MemberHomePage({
  onNavigate,
  empty = false,
}: {
  onNavigate: (screen: Screen, id?: number) => void;
  empty?: boolean;
}) {
  const passQuery = useAllMyPasses({}, !empty);
  const reservedQuery = useGetMyReservations(
    { page: 1, size: 3, status: "RESERVED", order: "ASC" },
    { query: { enabled: !empty } },
  );
  const allReservationsQuery = useGetMyReservations(
    { page: 1, size: 1 },
    { query: { enabled: !empty } },
  );
  const pass = nextPass(passQuery.data?.content ?? []);
  const reserved = reservedQuery.data?.content ?? [];
  // 화면을 연 시각 이후에 시작하는 공개 수업. 조회 키가 매번 바뀌지 않도록 연 시각을 고정한다.
  const [openedAt] = useState(currentTime);
  const lessonsQuery = useGetLessons(
    { from: openedAt, status: "PUBLISHED", order: "ASC", page: 1, size: HOME_LESSON_LIMIT },
    { query: { enabled: !empty, refetchOnWindowFocus: true } },
  );
  const now = Date.parse(currentTime());
  const publicLessons = empty ? [] : upcomingLessons(lessonsQuery.data?.content ?? [], now);
  const metrics: { icon: LucideIcon; label: string; value: string; low?: boolean; target: Screen }[] = [
    {
      icon: CalendarCheck,
      label: "예약 완료",
      value: reservedQuery.data ? String(reservedQuery.data.pageInfo.totalElements) : "—",
      target: "reservations",
    },
    {
      icon: Ticket,
      label: "보유 이용권",
      value: passQuery.data ? String(passQuery.data.pageInfo.totalElements) : "—",
      target: "passes",
    },
    {
      icon: ChartPie,
      label: "이용권 잔여 횟수",
      low: pass && isLowBalance(pass.remainingCount),
      value: passQuery.data ? `${pass?.remainingCount ?? 0}회` : "—",
      target: "passes",
    },
    {
      icon: History,
      label: "전체 예약 내역",
      value: allReservationsQuery.data
        ? String(allReservationsQuery.data.pageInfo.totalElements)
        : "—",
      target: "reservations",
    },
  ];

  return (
    <div className="home-page">
      <StudioHomeHeading title="내 수업과 신청 현황">
        <Button variant="link" size="sm" onClick={() => onNavigate("classes")}>
          수업 목록 보기 <ChevronRight aria-hidden="true" />
        </Button>
      </StudioHomeHeading>
      <section className="studio-home-summary" aria-label="내 현황 요약">
        {metrics.map((item) => (
          <HomeMetric
            key={item.label}
            icon={item.icon}
            label={item.label}
            value={item.value}
            low={item.low}
            onClick={() => onNavigate(item.target)}
          />
        ))}
      </section>
      <div className="home-columns">
        <HomePanel
          variant="public"
          title="수업 목록"
          action={
            <Button
              variant="ghost"
              onClick={() => onNavigate("timetable")}
            >
              전체 보기
            </Button>
          }
        >
          {publicLessons.length ? (
            <div className="studio-home-lessons" aria-label="예정된 수업 목록">
              {publicLessons.map((lesson) => (
                <StudioLessonRow key={lesson.id} title={lesson.title} startAt={lesson.startAt} endAt={lesson.endAt}
                  dateLabel={dateInSeoul(lesson.startAt).slice(5).replace("-", ".") + " " + weekdayFormatter.format(new Date(lesson.startAt))}
                  instructor={lesson.instructor.name} room={lesson.room.name}
                  color={lesson.instructor.color ?? fallbackInstructorColor(lesson.instructor.id)}
                  action="상세 보기" onClick={() => onNavigate("lesson-detail", lesson.id)}>
                  <span>예약 {lesson.reservedCount}/{lesson.capacity}명</span>
                  <StatusBadge domain="lesson" status={homeLessonStatus(lesson, now)} />
                </StudioLessonRow>
              ))}
            </div>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {lessonsQuery.isPending && !empty
                    ? "수업을 불러오는 중입니다"
                    : lessonsQuery.isError
                      ? "수업을 불러오지 못했습니다"
                      : "예정된 수업이 없습니다"}
                </EmptyTitle>
                <EmptyDescription>
                  {lessonsQuery.isError
                    ? "잠시 후 다시 확인해 주세요."
                    : "새 수업이 공개되면 이곳에서 확인할 수 있습니다."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </HomePanel>
        <div className="home-side">
          <HomePanel
            variant="reservations"
            title="내가 예약한 수업"
          >
            {reserved.length ? (
              <div className="home-reservation-list">
                {reserved.map((item) => {
                  const lesson = item.lesson;
                  return (
                    <div
                      className="home-reservation"
                      key={item.id}
                    >
                      <div>
                        <h3>{lesson.title}</h3>
                        <p className="home-reservation-info">
                          <time dateTime={lesson.startAt}>
                            {seoulDate(lesson.startAt).replace(/-/g, ".")} {seoulTime(lesson.startAt)}
                          </time>
                          <span>{lesson.instructor?.name ?? "-"}</span>
                        </p>
                      </div>
                      <div className="home-reservation-action">
                        <StatusBadge
                          domain="reservation"
                          status="RESERVED"
                        />
                        <Button
                          variant="ghost"
                          onClick={() => onNavigate("reservation-detail", item.id)}
                        >
                          내역 보기
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {reservedQuery.isPending && !empty
                      ? "예약을 불러오는 중입니다"
                      : reservedQuery.isError
                        ? "예약을 불러오지 못했습니다"
                        : "예약한 수업이 없습니다"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {reservedQuery.isError
                      ? "잠시 후 다시 확인해 주세요."
                      : "수업 목록에서 예약할 수 있습니다."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </HomePanel>
          <HomePanel
            variant="pass"
            title="사용 중인 이용권"
            action={
              <Button
                variant="ghost"
                onClick={() => (pass ? onNavigate("pass-detail", pass.id) : onNavigate("passes"))}
              >
                상세 보기
              </Button>
            }
          >
            {pass ? (
              <>
                <div className="home-pass-heading">
                  <h3>{pass.passProduct.name}</h3>
                  <StatusBadge
                    domain="pass"
                    status={pass.status}
                  />
                </div>
                <PassUsage
                  pass={passUsage(pass)}
                  compact
                />
                <div className="home-pass-footer">
                  <p className="home-pass-note">예약 시 1회씩 차감됩니다.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigate("timetable", pass.instructor.id)}
                  >
                    담당 강사 수업 보기
                  </Button>
                </div>
              </>
            ) : (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {passQuery.isPending && !empty
                      ? "이용권을 불러오는 중입니다"
                      : passQuery.isError
                        ? "이용권을 불러오지 못했습니다"
                        : "사용 중인 이용권이 없습니다"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {passQuery.isError
                      ? "잠시 후 다시 확인해 주세요."
                      : "내 이용권에서 잔여 횟수와 만료일을 확인할 수 있습니다."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </HomePanel>
        </div>
      </div>
    </div>
  );
}
