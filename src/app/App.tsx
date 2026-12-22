import { AppRouter } from "@/app/router";
import { AuthProvider } from "@/features/auth/AuthContext";
import { MangaUploadProvider } from "@/features/admin/hooks/useMangaUpload";

export function App() {
  return (
    <AuthProvider>
      <MangaUploadProvider>
        <AppRouter />
      </MangaUploadProvider>
    </AuthProvider>
  );
}

