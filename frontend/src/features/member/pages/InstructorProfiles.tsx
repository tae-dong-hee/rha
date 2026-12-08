import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, ArrowDown, ArrowUpRight, ZoomIn, ZoomOut } from "lucide-react";
import { apiRequest, getProfileImage } from "@/api/client";
import { Dialog } from "@/components/ui/Dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QueryState } from "@/features/admin/AdminUI";
import { useDeleteInstructorProfile, useSaveInstructorProfileOrder } from "@/api/generated/api";
import { toast } from "sonner";
import { ProfilePhotoEditor, type InstructorProfile as Profile } from "./ProfilePhotoEditor";
import "./instructor-profiles.css";

const media = "/instructor-media/";

function ProfileImage({ profile, full = false }: { profile: Profile; full?: boolean }) {
  const path = profile.revision
    ? media +
      "photos/" +
      profile.revision +
      "/" +
      (full ? "original." + profile.extension : "thumbnail.jpg")
    : media + profile.key + (full ? ".jpg" : ".webp");
  const query = useQuery({
    queryKey: ["instructor-image", path],
    queryFn: ({ signal }) => getProfileImage(path, signal),
    staleTime: Infinity,
    gcTime: 0,
  });
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!query.data) return;
    const next = URL.createObjectURL(query.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [query.data]);
  if (query.isError) return <span role="status">사진을 불러오지 못했습니다.</span>;
  if (!url) return <span role="status">사진 불러오는 중</span>;
  return (
    <img
      src={url}
      alt={profile.name + " " + profile.role + " 프로필 및 자격사항"}
    />
  );
}

export function InstructorProfiles({ editable = false }: { editable?: boolean }) {
  const [editor, setEditor] = useState<Profile | "new" | null>(null);
  const order = useSaveInstructorProfileOrder();
  const remove = useDeleteInstructorProfile();
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const profiles = useQuery({
    queryKey: ["instructor-profiles"],
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => apiRequest<Profile[]>(media + "index.json", { signal }),
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = profiles.data?.find((profile) => profile.key === selectedKey);
  const [zoomed, setZoomed] = useState(false);
  async function deleteProfile(profile: Profile) {
    try {
      await remove.mutateAsync({
        key: profile.key,
        params: { revision: profile.revision ?? "original" },
      });
      toast.success(profile.name + " 프로필을 삭제했습니다.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "프로필을 삭제하지 못했습니다.");
    } finally {
      await profiles.refetch();
    }
  }
  async function move(index: number, delta: number) {
    if (!profiles.data || order.isPending) return;
    const previous = profiles.data.map((profile) => profile.key);
    const keys = [...previous];
    [keys[index], keys[index + delta]] = [keys[index + delta], keys[index]];
    try {
      await order.mutateAsync({ data: { previous, keys } });
      toast.success("표시 순서를 저장했습니다.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "순서를 저장하지 못했습니다.");
    } finally {
      await profiles.refetch();
    }
  }
  return (
    <section className="menu-page instructor-profiles">
      <div className="profile-gallery-heading">
        <h1>강사 소개</h1>
        {editable && <Button onClick={() => setEditor("new")}>강사 소개 등록</Button>}
      </div>
      <QueryState query={profiles}>
        {profiles.data?.length === 0 ? (
          <p
            role="status"
            className="menu-muted"
          >
            등록된 강사 소개가 없습니다.
          </p>
        ) : (
          <ul className="profile-gallery">
            {profiles.data?.map((profile, index) => (
              <li key={profile.key}>
                <button
                  className="profile-card"
                  type="button"
                  aria-label={profile.name + " " + profile.role + " 프로필 보기"}
                  onClick={() => {
                    setZoomed(false);
                    setSelectedKey(profile.key);
                  }}
                >
                  <span className="profile-card-caption">
                    <strong>{profile.name}</strong>
                    <Badge variant="secondary">{profile.role}</Badge>
                    <ArrowUpRight
                      aria-hidden
                      size={16}
                    />
                  </span>
                  <span className="profile-thumbnail">
                    <ProfileImage profile={profile} />
                  </span>
                </button>
                {editable && (
                  <div className="profile-edit-actions">
                    <Button
                      variant="outline"
                      onClick={() => setEditor(profile)}
                      aria-label={profile.name + " 사진 교체"}
                    >
                      사진 교체
                    </Button>
                    <Button
                      variant="warning"
                      aria-label={profile.name + " 프로필 삭제"}
                      disabled={remove.isPending}
                      onClick={() => setDeleteTarget(profile)}
                    >
                      삭제
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={profile.name + " 앞으로 이동"}
                      disabled={index === 0 || order.isPending}
                      onClick={() => void move(index, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={profile.name + " 뒤로 이동"}
                      disabled={index === (profiles.data?.length ?? 0) - 1 || order.isPending}
                      onClick={() => void move(index, 1)}
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {editable && editor && (
        <ProfilePhotoEditor
          profile={editor === "new" ? null : editor}
          onClose={() => setEditor(null)}
          onRefresh={profiles.refetch}
        />
      )}
      {editable && deleteTarget && (
        <Dialog
          dialog={{
            title: deleteTarget.name + " 프로필을 삭제할까요?",
            body: "관리자와 회원의 강사 소개 목록에서 삭제됩니다.",
            action: "프로필 삭제",
            destructive: true,
          }}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void deleteProfile(deleteTarget)}
        />
      )}
      {selected && (
        <Dialog
          dialog={{ title: selected.name + " " + selected.role, body: "강사 프로필 원본" }}
          onClose={() => setSelectedKey(null)}
          footerAction={
            <Button
              variant="outline"
              aria-pressed={zoomed}
              onClick={() => setZoomed(!zoomed)}
            >
              {zoomed ? <ZoomOut /> : <ZoomIn />}
              {zoomed ? "화면에 맞추기" : "원본 크기"}
            </Button>
          }
        >
          <div
            className="profile-original"
            data-zoomed={zoomed}
            tabIndex={0}
            role="region"
            aria-label="프로필 원본"
          >
            <ProfileImage
              profile={selected}
              full
            />
          </div>
        </Dialog>
      )}
    </section>
  );
}
