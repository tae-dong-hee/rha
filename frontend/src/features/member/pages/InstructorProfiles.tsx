import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ZoomIn, ZoomOut } from "lucide-react";
import { apiRequest, getProfileImage } from "@/api/client";
import { Dialog } from "@/components/ui/Dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QueryState } from "@/features/admin/AdminUI";
import "./instructor-profiles.css";

type Profile = { key: string; name: string; role: string };
const media = "/instructor-media/";

function ProfileImage({ profile, full = false }: { profile: Profile; full?: boolean }) {
  const path = media + profile.key + (full ? ".jpg" : ".webp");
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

export function InstructorProfiles() {
  return (
    <section className="menu-page instructor-profiles">
      <h1>강사 소개</h1>
      <InstructorProfileGallery />
    </section>
  );
}

export function InstructorProfileGallery() {
  const profiles = useQuery({
    queryKey: ["instructor-profiles"],
    queryFn: ({ signal }) => apiRequest<Profile[]>(media + "index.json", { signal }),
  });
  const [selected, setSelected] = useState<Profile | null>(null);
  const [zoomed, setZoomed] = useState(false);
  return (
    <>
      <QueryState query={profiles}>
        <ul className="profile-gallery">
          {profiles.data?.map((profile) => (
            <li key={profile.key}>
              <button
                className="profile-card"
                type="button"
                aria-label={profile.name + " " + profile.role + " 프로필 보기"}
                onClick={() => {
                  setZoomed(false);
                  setSelected(profile);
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
            </li>
          ))}
        </ul>
      </QueryState>
      {selected && (
        <Dialog
          dialog={{ title: selected.name + " " + selected.role, body: "강사 프로필 원본" }}
          onClose={() => setSelected(null)}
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
    </>
  );
}
