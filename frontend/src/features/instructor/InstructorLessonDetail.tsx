import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { WorkspacePage } from "@/components/layout/WorkspacePage";
import { QueryState } from "@/features/admin/AdminUI";
import { isLessonEditable, LessonStatusActions } from "@/features/admin/LessonPages";
import { LessonInfoCard } from "@/features/timetable/LessonInfoCard";
import { useLessonPermissions } from "@/features/timetable/lessonPermissions";
import type { DashboardUser } from "@/features/dashboard/model";
import type { AttendanceChange, AttendanceStatus } from "./model";
import { InstructorLessonRoster } from "./InstructorLessonRoster";

export function InstructorLessonDetail({
  lessonId,
  user,
  canViewReservations,
  changes,
  onRecorded,
  onBack,
}: {
  lessonId: number;
  user: DashboardUser;
  canViewReservations: boolean;
  changes: AttendanceChange[];
  onRecorded: (
    reservation: api.Reservation,
    status: AttendanceStatus,
    reason: string,
  ) => void;
  onBack: () => void;
}) {
  const lesson = api.useGetLesson(lessonId);
  const { canUpdate, canCancel, ownOnly } = useLessonPermissions(user);
  const selected = lesson.data;
  const own = selected?.instructor.id === user.id;
  const editable = selected && own && isLessonEditable(selected);
  const update = !!editable && canUpdate(selected);
  const cancel = !!editable && canCancel(selected);
  if (selected && !own && (ownOnly || selected.status !== "PUBLISHED")) {
    return (
      <Button
        variant="ghost"
        onClick={onBack}
      >
        내 수업으로 돌아가기
      </Button>
    );
  }
  return (
    <WorkspacePage
      className="instructor-page"
      title={lesson.data?.title ?? "수업 상세"}
      description={own ? "수업 정보와 예약자의 출결을 확인합니다." : "공개된 수업 정보입니다."}
      action={
        <Button
          variant="ghost"
          onClick={onBack}
        >
          수업으로
        </Button>
      }
    >
      <QueryState query={lesson}>
        {lesson.data && (
          <>
            <LessonInfoCard
              lesson={lesson.data}
              action={
                (update || cancel) && (
                  <div className="menu-actions">
                    <LessonStatusActions
                      key={String(update) + String(cancel)}
                      lesson={lesson.data}
                      canUpdate={update}
                      canCancel={cancel}
                    />
                  </div>
                )
              }
            />
            {own && (
              <InstructorLessonRoster
                lessonId={lessonId}
                user={user}
                canViewReservations={canViewReservations}
                changes={changes}
                onRecorded={onRecorded}
              />
            )}
          </>
        )}
      </QueryState>
    </WorkspacePage>
  );
}
