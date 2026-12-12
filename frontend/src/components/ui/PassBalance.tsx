export function isLowBalance(count: number) {
  return count <= 3;
}

export function PassBalance({ remaining, total }: { remaining: number; total?: number }) {
  return (
    <span
      className="pass-count-label"
      data-pass-low={isLowBalance(remaining)}
    >
      {total != null && <span>총 {total}회 중 </span>}
      <strong>
        {remaining}회{total != null && " 남음"}
      </strong>
    </span>
  );
}
