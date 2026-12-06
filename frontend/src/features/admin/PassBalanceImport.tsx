import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetMemberDirectoryQueryOptions,
  getGetMemberDirectoryQueryKey,
  useImportHistoricalPassBalances,
  type DirectoryMember,
  type HistoricalBalanceImportRow,
} from "@/api/generated/api";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";

export function PassBalanceImport() {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<HistoricalBalanceImportRow[]>([]);
  const save = useImportHistoricalPassBalances();
  async function download() {
    setBusy(true);
    setMessage("");
    try {
      const members = new Map<number, DirectoryMember>();
      let page = 1,
        pages;
      do {
        const data = await client.fetchQuery({
          ...getGetMemberDirectoryQueryOptions({ group: "UNKNOWN", page, size: 100 }),
          staleTime: 0,
        });
        for (const m of data.content) if (m.historicalId !== null) members.set(m.historicalId, m);
        pages = data.pageInfo.totalPages;
      } while (++page <= pages);
      const blob = await (
        await import("./passBalanceWorkbook")
      ).writeBalances([...members.values()]);
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = "르하_기존회원_이용권_확인.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(members.size + "명의 엑셀 양식을 내려받았습니다.");
    } catch {
      setMessage("양식을 내려받지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  async function select(file: File) {
    setBusy(true);
    setPending([]);
    setMessage("");
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 5 * 1024 * 1024)
        throw Error("5MB 이하의 .xlsx 양식을 선택해 주세요.");
      const result = await (
        await import("./passBalanceWorkbook")
      ).readBalances(await file.arrayBuffer());
      setPending(result.rows);
      setMessage("작성 " + result.rows.length + "명, 미입력 " + result.skipped + "명");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "엑셀 파일을 읽지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    setBusy(true);
    try {
      const result = await save.mutateAsync({ data: { rows: pending } });
      setPending([]);
      setMessage("반영 " + result.saved + "명, 이미 같은 값 " + result.unchanged + "명");
      await client.invalidateQueries({ queryKey: getGetMemberDirectoryQueryKey() });
    } catch (e) {
      const details =
        e instanceof ApiError
          ? e.problem.invalidParams?.map((x) => x.field + " " + x.reason).join(", ")
          : "";
      setMessage(details || (e instanceof Error ? e.message : "저장에 실패했습니다."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={download}
        >
          엑셀 내려받기
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          엑셀 올리기
        </Button>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          aria-label="이용권 엑셀 파일"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void select(file);
          }}
        />
        {pending.length > 0 && (
          <Button
            disabled={busy}
            onClick={apply}
          >
            작성한 {pending.length}명 반영
          </Button>
        )}
      </div>
      <div
        role="status"
        className="text-sm text-muted-foreground"
      >
        {busy ? "처리 중…" : message}
      </div>
    </div>
  );
}
