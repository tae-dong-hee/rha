import { useState, type FormEvent } from "react";
import { useCreateInstructorProfile, useReplaceInstructorPhoto } from "@/api/generated/api";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export type InstructorProfile = {
  key: string;
  name: string;
  role: string;
  revision?: string | null;
  extension?: "jpg" | "png" | null;
};

export function ProfilePhotoEditor({
  profile,
  onClose,
  onRefresh,
}: {
  profile: InstructorProfile | null;
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const create = useCreateInstructorProfile();
  const replace = useReplaceInstructorPhoto();
  const busy = create.isPending || replace.isPending;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const photo = fields.get("photo");
    if (!(photo instanceof File) || !photo.size || photo.size > 8 * 1024 * 1024) {
      setError("8MB 이하의 JPG 또는 PNG 사진을 선택해 주세요.");
      return;
    }
    setError("");
    try {
      if (profile) {
        await replace.mutateAsync({
          key: profile.key,
          data: { photo, revision: profile.revision ?? "original" },
        });
      } else {
        await create.mutateAsync({
          data: {
            key,
            name: String(fields.get("name")).trim(),
            role: String(fields.get("role")).trim(),
            photo,
          },
        });
      }
      await onRefresh();
      toast.success(profile ? "사진을 교체했습니다." : "강사 소개를 등록했습니다.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다. 다시 시도해 주세요.");
      await onRefresh();
    }
  }
  return (
    <Dialog
      dialog={{
        title: profile ? profile.name + " 사진 교체" : "강사 소개 등록",
        body: "회원에게 표시할 프로필 사진",
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
      footerAction={
        <Button
          type="submit"
          form="profile-photo-form"
          disabled={busy}
        >
          {busy ? "저장 중" : "저장"}
        </Button>
      }
    >
      <form
        id="profile-photo-form"
        className="profile-photo-form"
        onSubmit={submit}
      >
        {!profile && (
          <>
            <label>
              이름
              <Input
                name="name"
                required
                maxLength={50}
              />
            </label>
            <label>
              직함
              <Input
                name="role"
                defaultValue="강사"
                required
                maxLength={30}
              />
            </label>
          </>
        )}
        <label>
          프로필 사진
          <Input
            name="photo"
            type="file"
            accept="image/jpeg,image/png"
            required
          />
        </label>
        <p className="menu-muted">JPG 또는 PNG, 최대 8MB</p>
        {error && <p role="alert">{error}</p>}
      </form>
    </Dialog>
  );
}
