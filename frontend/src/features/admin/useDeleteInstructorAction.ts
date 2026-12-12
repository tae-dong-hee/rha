import { useQueryClient } from "@tanstack/react-query";
import * as api from "@/api/generated/api";
import type { Action } from "./AdminUI";

export function useDeleteInstructorAction() {
  const client = useQueryClient();
  const remove = api.useDeleteResignedInstructor();

  return (member: api.Member, onDeleted: () => void): Action => ({
    title: `${member.name} 강사 계정을 삭제하시겠어요?`,
    description: `${member.email} 계정은 삭제 후 복구할 수 없습니다. 기존 수업, 이용권, 정산 이력은 보존됩니다. 같은 이메일로 다시 가입하면 새 회원 계정이 만들어집니다.`,
    submitLabel: "강사 삭제",
    submitVariant: "destructive",
    danger: true,
    onSubmit: async () => {
      await remove.mutateAsync({ memberId: member.id });
      onDeleted();
      client.removeQueries({ queryKey: api.getGetMemberQueryKey(member.id), exact: true });
    },
  });
}
