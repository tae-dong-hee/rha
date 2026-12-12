import { Phone, X } from "lucide-react";
import { Popover as Primitive } from "radix-ui";
import { useGetMember, type MemberSummary } from "@/api/generated/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function ContactRow({ member }: { member: MemberSummary }) {
  const query = useGetMember(member.id, {
    query: {
      retry: false,
      refetchOnMount: "always",
      gcTime: 0,
      select: (record) => record.phoneNumber,
    },
  });
  const number = query.data?.replace(/^(01\d)(\d{3,4})(\d{4})$/, "$1-$2-$3");
  return (
    <div>
      <strong>{member.name}</strong>
      {query.isPending || query.isFetching ? (
        "조회 중"
      ) : query.isError || !number ? (
        "연락처 확인 불가"
      ) : (
        <a href={"tel:" + number.replace(/[^+0-9]/g, "")}>
          <Phone
            size={15}
            aria-hidden
          />
          {number}
        </a>
      )}
    </div>
  );
}

export function GroupContacts({
  members,
  canRead,
  label,
}: {
  members: MemberSummary[];
  canRead: boolean;
  label?: string;
}) {
  const text = label ?? members.map((m) => m.name).join(", ");
  if (!canRead || !members.length) return <>{text}</>;
  // Radix mounts the content only on click. No phone numbers are fetched with the calendar.
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group-contact-trigger"
          aria-label={text + " 예약 회원 연락처 보기"}
        >
          {text}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        sideOffset={10}
        collisionPadding={10}
        className="group-contacts"
        aria-label="예약 회원 연락처"
      >
        <header>
          예약 회원 {members.length}명
          <Primitive.Close aria-label="연락처 닫기">
            <X
              size={18}
              aria-hidden
            />
          </Primitive.Close>
        </header>
        {members.map((member) => (
          <ContactRow
            member={member}
            key={member.id}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}
