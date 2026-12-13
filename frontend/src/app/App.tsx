import { useMediaQuery } from "@/hooks/use-mobile";
import { InstructorPage, isInstructorScreen } from "@/features/instructor/InstructorPage";
import { InstructorLessonRoster } from "@/features/instructor/InstructorLessonRoster";
import { InstructorLessonDetail } from "@/features/instructor/InstructorLessonDetail";
import { InstructorMembers } from "@/features/instructor/InstructorMembers";
import { InstructorHomePage } from "@/features/instructor/InstructorHomePage";
import type { AttendanceChange, AttendanceStatus } from "@/features/instructor/model";
import { Collapsible } from "radix-ui";
import {
  BookOpen,
  CalendarDays,
  CalendarOff,
  ChartColumn,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  DoorOpen,
  GraduationCap,
  Grid2X2,
  History,
  House,
  ListChecks,
  Package,
  Receipt,
  Settings,
  SlidersHorizontal,
  Ticket,
  TrendingUp,
  UserMinus,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as api from "@/api/generated/api";
import type { CSSProperties } from "react";
import { AppFooter } from "../components/layout/AppFooter";
import { useNotificationBell } from "../components/layout/NotificationBell";
import { useDesktopNotifications } from "../components/layout/useDesktopNotifications";
import { LiveNotifications } from "../components/layout/LiveNotifications";
import { AppHeader } from "../components/layout/AppHeader";
import { BrandLogo } from "../components/layout/BrandLogo";
import { PageBreadcrumb } from "../components/layout/PageBreadcrumb";
import {
  canAccessScreen,
  getMenuScreen,
  getNavigation,
  type MenuScreen,
  type NavigationItem,
  type Permission,
} from "../config/access";
import { authenticatedPermissions } from "../config/access";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { HomePage } from "../features/member/pages/HomePage";
import { AccountPage } from "../features/member/pages/AccountPage";
import { LessonDetailPage } from "../features/member/pages/LessonsPage";
import { roleLabels, seoulDate, type DashboardUser } from "@/features/dashboard/model";
import { PassDetailPage, PassesPage } from "../features/member/pages/PassesPage";
import { ReservationsPage, ReservationDetailPage } from "../features/member/pages/ReservationsPage";
import { NOTIFICATION_POLL_MS } from "../features/member/pages/NotificationDetail";
import { NotificationsPage } from "../features/member/pages/NotificationsPage";
import { pendingEmail } from "@/features/auth/pendingEmail";
import { useScreenHistory } from "./useScreenHistory";
import { initialDirectory, type DirectoryView } from "@/features/admin/MemberDirectory";
import type { Screen } from "./routes";
import { DashboardError, DashboardLoading } from "@/features/dashboard/DashboardState";
import type { HomeView } from "@/features/dashboard/viewState";
import { AdminWorkspace, useAdminDashboard } from "@/features/admin/AdminWorkspace";
import { LessonsPage as AdminLessonsPage, ReservationsList } from "@/features/admin/LessonPages";
import { QueryState } from "@/features/admin/AdminUI";
import { isSchedulePreviewLink } from "@/features/timetable/SchedulePreview";
import { TimetablePage, type LessonView } from "@/features/timetable/TimetablePage";
import { fallbackInstructorColor } from "@/features/instructor/colors";
import { InstructorProfiles } from "@/features/member/pages/InstructorProfiles";
import "./legacy.css";
import "./shell.css";
import "./workspace.css";

const menuIcons: Record<MenuScreen, LucideIcon> = {
  home: House,
  timetable: CalendarDays,
  passes: Ticket,
  "instructor-profiles": GraduationCap,
  reservations: ClipboardCheck,
  profile: UserRound,
  "instructor-members": UsersRound,
  "admin-members": UsersRound,
  "admin-instructors": GraduationCap,
  "admin-lessons": BookOpen,
  "admin-passes": Ticket,
  "admin-reports": ChartColumn,
  absences: CalendarOff,
  "activity-logs": History,
  "admin-settings": Settings,
};

const submenuIcons: Partial<Record<Screen, LucideIcon>> = {
  "admin-instructors": UsersRound,
  "admin-instructor-profiles": UserRound,
  "admin-absences": CalendarOff,
  "admin-resignations": UserMinus,
  "admin-passes": Ticket,
  "admin-payments": CreditCard,
  "admin-settlements": Receipt,
  "admin-statistics": ListChecks,
  "admin-sales-statistics": TrendingUp,
  "admin-settings": SlidersHorizontal,
  "admin-products": Package,
  "admin-types": Grid2X2,
  "admin-rooms": DoorOpen,
};

function App({
  user,
  name = user.name,
  onLogout,
  onLogin,
  initialHomeView = "normal",
}: {
  user: DashboardUser;
  name?: string;
  onLogout: (trigger?: HTMLElement) => void;
  onLogin: () => void;
  initialHomeView?: HomeView;
}) {
  const [homeView, setHomeView] = useState(initialHomeView);
  const [resumeInstructor] = useState(
    () => user.role === "ADMIN" && pendingEmail(user.id)?.screen === "verify",
  );
  const history = useScreenHistory<{
    screen: Screen;
    selectedId: number;
    timetableInstructorId?: number;
    directory: DirectoryView;
  }>({
    screen: resumeInstructor
      ? "admin-instructor-register"
      : user.role === "MEMBER" && isSchedulePreviewLink() ? "timetable" : "home",
    selectedId: 101,
    directory: initialDirectory,
  });
  const { screen: requestedScreen, selectedId, timetableInstructorId, directory } = history.route;
  const data = { lessons: [], reservations: [], absences: [], notifications: [] };
  const [instructorChanges, setInstructorChanges] = useState<AttendanceChange[]>([]);
  const admin = useAdminDashboard(user.role === "ADMIN");
  const viewData = user.role === "ADMIN" && homeView !== "empty" ? admin.data : data;
  const { bell, ring, soundEnabled } = useNotificationBell(user.id);
  const touchDevice = useMediaQuery("(hover: none) and (pointer: coarse)");
  const narrowScreen = useMediaQuery("(max-width: 767px)");
  const desktop = useDesktopNotifications(user.id, user.role === "ADMIN" && !touchDevice);
  const unread = api.useGetMyUnreadNotificationCount({
    query: { refetchInterval: NOTIFICATION_POLL_MS },
  });
  const unreadCount = homeView === "empty" ? 0 : (unread.data?.unreadCount ?? 0);
  const profile = api.useGetMyProfile({
    query: {
      enabled: user.role === "INSTRUCTOR",
      refetchOnWindowFocus: true,
      refetchInterval: user.role === "INSTRUCTOR" ? 60_000 : false,
    },
  });
  const permissions = new Set(authenticatedPermissions);
  if (
    user.role === "INSTRUCTOR" &&
    profile.isSuccess &&
    profile.data.id === user.id &&
    profile.data.permissions?.includes("MEMBER_READ")
  ) {
    permissions.add("member.read");
  }
  const navigation = getNavigation(user.role, permissions);
  const screen = requestedScreen === "instructor-members" &&
    !canAccessScreen(requestedScreen, user.role, permissions) ? "home" : requestedScreen;

  const fixedInstructorId =
    user.role === "ADMIN" && screen === "admin-instructor-timetable" ? selectedId : undefined;

  const onApiAttendanceRecorded = (
    reservation: api.Reservation,
    status: AttendanceStatus,
    reason: string,
  ) => {
    setInstructorChanges((previous) => [
      {
        id: (previous[0]?.id ?? 0) + 1,
        reservationId: reservation.id,
        lessonId: reservation.lesson.id,
        member: reservation.member.name,
        before: reservation.status,
        after: status,
        reason,
        at: new Date().toISOString(),
      },
      ...previous,
    ]);
  };

  const go = (next: Screen, id?: number) => {
    if (user.role === "ADMIN") {
      if (next === "today-lessons") next = "admin-lessons";
      if (next === "attendance-overview") next = "admin-lessons";
      if (next === "absence-requests") next = "admin-absences";
    }
    if (user.role === "INSTRUCTOR") {
      if (
        [
          "today-lessons",
          "attendees",
          "attendance",
          "attendance-overview",
          "attendance-corrections",
        ].includes(next)
      ) {
        next = "timetable";
      }
      if (next === "absence-requests") next = "absences";
    }
    if (!canAccessScreen(next, user.role, permissions)) return;
    if (
      screen === "admin-member-detail" &&
      next === "admin-members" &&
      history.previous?.screen === next
    ) {
      window.history.back();
      return;
    }
    const memberTimetable = user.role === "MEMBER" && next === "timetable";
    const nextId = memberTimetable
      ? selectedId
      : (id ??
        ((user.role === "INSTRUCTOR" && next === "timetable") || next === "admin-settlement-create"
          ? 0
          : selectedId));
    const instructorId = memberTimetable ? id : timetableInstructorId;
    if (
      next === screen &&
      nextId === selectedId &&
      instructorId === timetableInstructorId &&
      !directory.saleMember
    )
      return;
    history.navigate({
      screen: next,
      selectedId: nextId,
      timetableInstructorId: instructorId,
      directory: initialDirectory,
    });
    window.scrollTo(0, 0);
  };

  const can = (permission: Permission) =>
    user.role === "MEMBER" && authenticatedPermissions.has(permission);

  return (
    <SidebarProvider
      className="member-sidebar-shell"
      style={{ "--sidebar-width": "var(--navigation-width)" } as CSSProperties}
    >
      <AppSidebar
        user={user}
        navigation={navigation}
        screen={screen}
        onNavigate={go}
      />
      <main className={`main-content${screen === "home" ? " home-main" : ""}`}>
        <AppHeader
          bell={bell}
          notificationSetting={desktop.menuItem}
          location={
            <>
              <MobileMenuButton />
              <PageBreadcrumb
                screen={screen}
                role={user.role}
              />
            </>
          }
          name={name}
          unreadCount={unreadCount}
          onNotificationClick={() => go("notifications")}
          onLogout={onLogout}
        />
        <LiveNotifications
          role={user.role}
          mobile={touchDevice || narrowScreen}
          desktopUserId={desktop.enabled ? user.id : undefined}
          soundEnabled={soundEnabled}
          onArrival={ring}
          onNavigate={go}
        />
        <div className="content">
          {screen === "instructor-members" ? (
            <InstructorMembers />
          ) : user.role === "INSTRUCTOR" && isInstructorScreen(screen) ? (
            <InstructorPage
              screen={screen}
              user={user}
            />
          ) : user.role === "INSTRUCTOR" && screen === "instructor-lesson-detail" ? (
            <InstructorLessonDetail
              lessonId={selectedId}
              user={user}
              canViewReservations={canAccessScreen(
                "attendees",
                user.role,
                authenticatedPermissions,
              )}
              changes={instructorChanges}
              onRecorded={onApiAttendanceRecorded}
              onBack={() => go("timetable", selectedId)}
            />
          ) : user.role === "MEMBER" && screen === "instructor-profiles" ? (
            <InstructorProfiles />
          ) : screen === "notifications" ? (
            <NotificationsPage
              role={user.role}
              onNavigate={go}
            />
          ) : screen === "timetable" ||
            screen === "classes" ||
            screen === "admin-lessons" ||
            fixedInstructorId !== undefined ? (
            <LessonViews
              key={`${screen}-${user.role === "MEMBER" ? (timetableInstructorId ?? "") : selectedId}`}
              fixedInstructorId={fixedInstructorId}
              screen={screen}
              user={user}
              initialLessonId={user.role === "INSTRUCTOR" ? selectedId : 0}
              initialInstructorId={screen === "timetable" ? timetableInstructorId : undefined}
              canViewReservations={canAccessScreen(
                "attendees",
                user.role,
                authenticatedPermissions,
              )}
              changes={instructorChanges}
              onRecorded={onApiAttendanceRecorded}
              onNavigate={go}
              canReserve={can("reservation.create")}
            />
          ) : screen === "home" && homeView === "loading" ? (
            <DashboardLoading />
          ) : screen === "home" && ["error", "expired", "forbidden"].includes(homeView) ? (
            <DashboardError
              status={homeView === "expired" ? 401 : homeView === "forbidden" ? 403 : 500}
              onRetry={() => setHomeView("normal")}
              onLogin={onLogin}
            />
          ) : user.role === "ADMIN" ? (
            screen === "home" ? (
              <QueryState query={admin}>
                <HomePage
                  user={user}
                  data={viewData}
                  screen="home"
                  empty={homeView === "empty"}
                  onNavigate={go}
                />
              </QueryState>
            ) : (
              <AdminWorkspace
                adminId={user.id}
                key={`${screen}-${selectedId}-${screen === "admin-members" ? history.position : ""}`}
                screen={screen}
                id={selectedId}
                directory={directory}
                changeDirectory={(view, replace) =>
                  history.navigate(
                    { ...history.route, screen: "admin-members", directory: view },
                    replace,
                  )
                }
                onNavigate={go}
              />
            )
          ) : user.role === "INSTRUCTOR" ? (
            <InstructorHomePage
              user={user}
              empty={homeView === "empty"}
              onNavigate={go}
            />
          ) : screen === "home" ? (
            <HomePage
              user={user}
              data={data}
              screen={screen}
              empty={homeView === "empty"}
              onNavigate={go}
            />
          ) : (
            <MemberScreen
              screen={screen}
              selectedId={selectedId}
              onNavigate={go}
              canReserve={can("reservation.create")}
              canCancel={can("reservation.cancel")}
              canUpdate={can("profile.update")}
              canChangePassword={can("password.change")}
            />
          )}
        </div>
        <AppFooter />
      </main>
    </SidebarProvider>
  );
}

function InstructorTimetableHeader({
  id,
  onNavigate,
}: {
  id: number;
  onNavigate: (screen: Screen, id?: number) => void;
}) {
  const instructor = api.useGetMember(id);
  return (
    <div className="menu-actions instructor-timetable-header">
      <strong>
        <span
          aria-hidden="true"
          className="timetable-legend-swatch instructor-tone"
          style={{
            "--instructor-color": instructor.data?.instructorColor ?? fallbackInstructorColor(id),
          } as CSSProperties}
        />
        {instructor.data ? `${instructor.data.name} 강사 시간표` : "강사 시간표"}
      </strong>
      <Button variant="outline" onClick={() => onNavigate("admin-instructor-detail", id)}>
        강사 상세
      </Button>
      <Button
        variant="ghost"
        aria-label="강사 목록으로"
        onClick={() => onNavigate("admin-instructors")}
      >
        목록으로
      </Button>
    </div>
  );
}

function LessonViews({
  screen,
  user,
  onNavigate,
  canReserve,
  initialLessonId,
  initialInstructorId,
  fixedInstructorId,
  canViewReservations,
  changes,
  onRecorded,
}: {
  screen: Screen;
  user: DashboardUser;
  onNavigate: (screen: Screen, id?: number) => void;
  canReserve: boolean;
  initialLessonId: number;
  initialInstructorId?: number;
  fixedInstructorId?: number;
  canViewReservations: boolean;
  changes: AttendanceChange[];
  onRecorded: (
    reservation: api.Reservation,
    status: AttendanceStatus,
    reason: string,
  ) => void;
}) {
  const narrow = useMediaQuery("(max-width: 1199px)");
  const initialLesson = api.useGetLesson(initialLessonId, {
    query: { enabled: user.role === "INSTRUCTOR" && initialLessonId > 0 },
  });
  const [view, setView] = useState<LessonView>(() => {
    if (fixedInstructorId !== undefined) return "week";
    if (screen === "classes" || (user.role === "INSTRUCTOR" && initialLessonId > 0)) return "list";
    return user.role === "ADMIN" ? "cards" : "day";
  });
  const [expanded, setExpanded] = useState(false);
  const pressedView = useRef<LessonView | null>(null);
  function expandableTab(value: "cards" | "day", label: string) {
    const active = view === value;
    return (
      <TabsTrigger
        value={value}
        title={active ? (expanded ? "다시 눌러 기본 보기" : "다시 눌러 크게 보기") : undefined}
        onPointerDown={() => {
          // Radix selects a different tab on mouse down, before its click arrives.
          pressedView.current = view;
        }}
        onClick={(event) => {
          if (active && (event.detail === 0 || pressedView.current === value))
            setExpanded((current) => !current);
          pressedView.current = null;
        }}
        onKeyDown={(event) => {
          if (active && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            if (!event.repeat) setExpanded((current) => !current);
          }
        }}
      >
        {label}
      </TabsTrigger>
    );
  }
  const adminList = user.role === "ADMIN" && view === "list" && fixedInstructorId === undefined;
  const compact = narrow && !adminList;
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(
    initialLessonId > 0 ? initialLessonId : null,
  );
  const [legendHost, setLegendHost] = useState<HTMLDivElement | null>(null);
  if (
    user.role === "INSTRUCTOR" &&
    initialLessonId > 0 &&
    (!initialLesson.data || initialLesson.isError)
  )
    return <QueryState query={initialLesson}>{null}</QueryState>;
  const roster = user.role === "INSTRUCTOR" && (
    <InstructorLessonRoster
      lessonId={selectedLessonId}
      user={user}
      canViewReservations={canViewReservations}
      changes={changes}
      onRecorded={onRecorded}
    />
  );
  return (
    <div
      className="lesson-workspace"
      data-compact={compact}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node))
          setExpanded(false);
      }}
    >
      <Tabs
        value={view}
        onValueChange={(value) => {
          setSelectedLessonId(null);
          setExpanded(false);
          setView(value as LessonView);
        }}
        className="lesson-views"
      >
        <div className="lesson-view-header">
          <TabsList aria-label="수업 보기 방식">
            {expandableTab("cards", "주간")}
            {expandableTab("day", "일간")}
            <TabsTrigger value="week">시간표</TabsTrigger>
            <TabsTrigger value="list">목록</TabsTrigger>
          </TabsList>
          {fixedInstructorId !== undefined ? (
            <InstructorTimetableHeader id={fixedInstructorId} onNavigate={onNavigate} />
          ) : (
            <div
              ref={setLegendHost}
              className="lesson-view-legend"
              role="region"
              aria-label="강사별 시간표 색상"
              tabIndex={0}
            />
          )}
        </div>
        <TabsContent value={view}>
          {adminList ? (
            <AdminLessonsPage
              embedded
              onNavigate={onNavigate}
            />
          ) : (
            <TimetablePage
              expanded={expanded}
              onCollapse={() => setExpanded(false)}
              compact={compact}
              compactRoster={compact && roster}
              user={user}
              onNavigate={onNavigate}
              canReserve={canReserve}
              view={view}
              legendHost={legendHost}
              initialDate={initialLesson.data ? seoulDate(initialLesson.data.startAt) : undefined}
              initialInstructorId={initialInstructorId}
              fixedInstructorId={fixedInstructorId}
              selectedLessonId={
                user.role === "INSTRUCTOR" || user.role === "ADMIN" ? selectedLessonId : undefined
              }
              onSelectLesson={
                user.role === "INSTRUCTOR" || user.role === "ADMIN"
                  ? setSelectedLessonId
                  : undefined
              }
            />
          )}
        </TabsContent>
      </Tabs>
      {!compact && roster}
      {user.role === "ADMIN" && view !== "list" && selectedLessonId !== null && (
        <section
          className="instructor-roster"
          aria-label="선택한 수업의 예약자와 출결"
        >
          <ReservationsList
            key={selectedLessonId}
            lessonId={selectedLessonId}
            onNavigate={onNavigate}
            compact
          />
        </section>
      )}
    </div>
  );
}

function AppSidebar({
  user,
  navigation,
  screen,
  onNavigate,
}: {
  user: DashboardUser;
  navigation: NavigationItem[];
  screen: Screen;
  onNavigate: (screen: Screen) => void;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const [openMenu, setOpenMenu] = useState<string | null>(getMenuScreen(screen));
  useEffect(() => {
    setOpenMenu(getMenuScreen(screen));
  }, [screen]);
  const navigate = (target: Screen) => {
    onNavigate(target);
    if (isMobile) setOpenMobile(false);
  };
  return (
    <Sidebar
      className="member-sidebar"
      aria-label={`${roleLabels[user.role]} 사이드 메뉴`}
    >
      <SidebarHeader className="member-sidebar-header">
        <button
          type="button"
          className="member-sidebar-brand"
          aria-label="홈으로 이동"
          onClick={() => {
            onNavigate("home");
            if (isMobile) setOpenMobile(false);
          }}
        >
          <BrandLogo variant="sidebar" />
        </button>
        {isMobile && (
          <Button
            variant="cancel"
            onClick={() => setOpenMobile(false)}
          >
            메뉴 닫기
          </Button>
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={`${roleLabels[user.role]} 메뉴`}>
              <SidebarMenu>
                {navigation.map((item) => {
                  const active = getMenuScreen(screen) === item.screen;
                  const Icon = menuIcons[item.screen];
                  if (item.children)
                    return (
                      <Collapsible.Root
                        key={item.screen}
                        asChild
                        open={openMenu === item.screen}
                        onOpenChange={(open) => setOpenMenu(open ? item.screen : null)}
                      >
                        <SidebarMenuItem>
                          <Collapsible.Trigger asChild>
                            <SidebarMenuButton
                              variant="brand"
                              size="lg"
                              isActive={active}
                            >
                              <span className="member-navigation-label">
                                <Icon aria-hidden="true" />
                                <span>{item.label}</span>
                              </span>
                              <ChevronRight
                                className="navigation-disclosure"
                                aria-hidden="true"
                              />
                            </SidebarMenuButton>
                          </Collapsible.Trigger>
                          <Collapsible.Content>
                            <SidebarMenuSub className="member-subnavigation">
                              {item.children.map((child) => {
                                const selected = child.activeScreens.includes(screen);
                                const ChildIcon = submenuIcons[child.screen] ?? Icon;
                                return (
                                  <SidebarMenuSubItem key={child.screen}>
                                    <SidebarMenuSubButton
                                      asChild
                                      isActive={selected}
                                      className="member-subnavigation-button"
                                    >
                                      <button
                                        type="button"
                                        aria-current={selected ? "page" : undefined}
                                        onClick={() => navigate(child.screen)}
                                      >
                                        <ChildIcon aria-hidden="true" />
                                        <span>{child.label}</span>
                                      </button>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                );
                              })}
                            </SidebarMenuSub>
                          </Collapsible.Content>
                        </SidebarMenuItem>
                      </Collapsible.Root>
                    );
                  return (
                    <SidebarMenuItem key={item.screen}>
                      <SidebarMenuButton
                        variant="brand"
                        size="lg"
                        isActive={active}
                        aria-current={active ? "page" : undefined}
                        onClick={() => {
                          onNavigate(item.screen);
                          if (isMobile) setOpenMobile(false);
                        }}
                      >
                        <span className="member-navigation-label">
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

function MobileMenuButton() {
  const { isMobile, openMobile, toggleSidebar } = useSidebar();
  if (!isMobile) return null;
  return (
    <Button
      variant="outline"
      aria-expanded={openMobile}
      onClick={toggleSidebar}
    >
      메뉴 열기
    </Button>
  );
}

function MemberScreen({
  screen,
  selectedId,
  onNavigate,
  canReserve,
  canCancel,
  canUpdate,
  canChangePassword,
}: {
  screen: Screen;
  selectedId: number;
  onNavigate: (screen: Screen, id?: number) => void;
  canReserve: boolean;
  canCancel: boolean;
  canUpdate: boolean;
  canChangePassword: boolean;
}) {
  switch (screen) {
    case "lesson-detail":
      return (
        <LessonDetailPage
          lessonId={selectedId}
          onBack={() => onNavigate("timetable")}
          canReserve={canReserve}
        />
      );
    case "passes":
      return <PassesPage onOpen={(id) => onNavigate("pass-detail", id)} />;
    case "pass-detail":
      return (
        <PassDetailPage
          passId={selectedId}
          onBack={() => onNavigate("passes")}
        />
      );
    case "reservations":
      return (
        <ReservationsPage
          canCancel={canCancel}
          onOpen={(id) => onNavigate("reservation-detail", id)}
        />
      );
    case "reservation-detail":
      return (
        <ReservationDetailPage
          reservationId={selectedId}
          onBack={() => onNavigate("reservations")}
        />
      );
    case "profile":
      return (
        <AccountPage
          canUpdate={canUpdate}
          canChangePassword={canChangePassword}
        />
      );
    default:
      return null;
  }
}

export { App };
