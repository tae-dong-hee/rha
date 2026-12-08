import { useGetReservation } from "@/api/generated/api";
import { Button } from "@/components/ui/button";

export function ReservationPassCount({ reservationId }: { reservationId: number }) {
  const query = useGetReservation(reservationId, { query: { staleTime: 0 } });
  const pass = query.data?.pass;
  if (query.isPending) return <span role="status">조회 중</span>;
  if (query.isError) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void query.refetch()}
      >
        횟수 다시 조회
      </Button>
    );
  }
  if (pass?.remainingCount == null || pass.totalCount == null) return <>횟수 정보 없음</>;
  return (
    <span>
      총 {pass.totalCount}회 중{" "}
      <strong className={pass.remainingCount <= 3 ? "text-destructive" : undefined}>
        {pass.remainingCount}회 남음
      </strong>
    </span>
  );
}
