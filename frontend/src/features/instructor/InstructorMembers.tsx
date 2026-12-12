import { useState } from "react";
import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import { PAGE_SIZE } from "@/components/ui/Pagination";
import { ReservationStatusBadge } from "@/components/ui/StatusBadge";
import { AdminPage, DataTable, Filters, QueryState, dateTime, filterValue } from "../admin/AdminUI";

// Keep the instructor view read-only and do not reuse the admin account editor.
export function InstructorMembers() {
  const [keyword, setKeyword] = useState<string>();
  const [page, setPage] = useState(1);
  const [member, setMember] = useState<api.Member | null>(null);
  const query = api.useGetMembers(
    { role: "MEMBER", keyword, page, size: PAGE_SIZE },
    { query: { gcTime: 0, refetchOnWindowFocus: true } },
  );
  return (
    <AdminPage
      title="회원 조회"
      description="등록된 회원과 예약 내역을 확인할 수 있습니다."
    >
      <Filters
        fields={[{ name: "keyword", label: "이름 또는 이메일 검색" }]}
        onApply={(values) => {
          setKeyword(filterValue(values, "keyword"));
          setPage(1);
        }}
      />
      <QueryState query={query}>
        <DataTable
          tableClassName="roster-table"
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          emptyDescription="검색어를 확인해 주세요."
          columns={[
            { label: "이름", render: (row) => <strong>{row.name}</strong> },
            { label: "휴대전화", render: (row) => row.phoneNumber },
            { label: "이메일", render: (row) => row.email },
            {
              label: "예약",
              render: (row) => (
                <Button
                  variant="outline"
                  aria-label={row.name + " 예약 내역"}
                  onClick={() => setMember(row)}
                >
                  예약 내역
                </Button>
              ),
            },
          ]}
        />
        {member && (
          <MemberReservations
            member={member}
            onClose={() => setMember(null)}
          />
        )}
      </QueryState>
    </AdminPage>
  );
}

function MemberReservations({ member, onClose }: { member: api.Member; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const query = api.useGetReservations(
    { memberId: member.id, page, size: PAGE_SIZE },
    { query: { gcTime: 0, refetchOnWindowFocus: true } },
  );
  return (
    <Dialog
      dialog={{ title: member.name + " 예약 내역", body: "회원의 수업 예약 내역입니다." }}
      onClose={onClose}
    >
      <QueryState query={query}>
        <DataTable
          tableClassName="roster-table"
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          empty="예약 내역이 없습니다"
          emptyDescription=""
          columns={[
            { label: "수업", render: (row) => <strong>{row.lesson.title}</strong> },
            { label: "일시", render: (row) => dateTime(row.lesson.startAt) },
            { label: "상태", render: (row) => <ReservationStatusBadge reservation={row} /> },
          ]}
        />
      </QueryState>
    </Dialog>
  );
}
