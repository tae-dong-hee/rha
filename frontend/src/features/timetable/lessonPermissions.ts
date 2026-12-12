import * as api from "@/api/generated/api";
import type { DashboardUser } from "@/features/dashboard/model";

const typeCodes = (permissions: readonly string[], prefix: string) =>
  permissions.filter((code) => code.startsWith(prefix)).map((code) => code.slice(prefix.length));

export function useLessonPermissions(user: DashboardUser) {
  const instructor = user.role === "INSTRUCTOR";
  const profile = api.useGetMyProfile({ query: { enabled: instructor } });
  const admin = user.role === "ADMIN";
  const permissions =
    instructor && profile.isSuccess && profile.data.id === user.id
      ? (profile.data?.permissions ?? [])
      : [];
  const createCodes = typeCodes(permissions, "LESSON_CREATE:");
  const updateCodes = typeCodes(permissions, "LESSON_UPDATE:");
  const cancelCodes = typeCodes(permissions, "LESSON_CANCEL:");
  const ownsType = (lesson: api.Lesson, codes: string[]) =>
    lesson.instructor.id === user.id && codes.includes(lesson.lessonType.code);
  return {
    canReadMembers: admin || permissions.includes("MEMBER_READ"),
    ownOnly: instructor && !permissions.includes("LESSON_READ_PUBLIC"),
    updateCodes: admin ? undefined : updateCodes,
    /** 개설할 수 있는 유형 코드. 관리자는 제한이 없어 undefined이다. */
    createCodes: admin ? undefined : createCodes,
    canCreate: admin || createCodes.length > 0,
    canUpdate: (lesson: api.Lesson) => admin || ownsType(lesson, updateCodes),
    canCancel: (lesson: api.Lesson) => admin || ownsType(lesson, cancelCodes),
    canManage: admin || createCodes.length > 0 || updateCodes.length > 0,
  };
}
