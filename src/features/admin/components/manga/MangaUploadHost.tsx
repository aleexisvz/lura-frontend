import { useQuery } from "@tanstack/react-query";
import { getTags } from "@/features/tags/api";
import { useAuth } from "@/features/auth/AuthContext";
import { useMangaUpload } from "../../hooks/useMangaUpload";
import { MangaUploadWizardModal } from "./MangaUploadWizardModal";
import { MangaUploadBubble } from "./MangaUploadBubble";
import "@/styles/admin.css";

// Lives in the app layout, not in the admin page, so the wizard and its bubble follow the admin around.
export function MangaUploadHost() {
  const { role } = useAuth();
  const { view } = useMangaUpload();
  const tagsQuery = useQuery({
    queryKey: ["tags", "MANGA"],
    queryFn: () => getTags("MANGA"),
    enabled: role === "ADMIN" && view === "open",
  });

  if (role !== "ADMIN") return null;

  return (
    <>
      <MangaUploadWizardModal availableTags={tagsQuery.data ?? []} />
      <MangaUploadBubble />
    </>
  );
}
