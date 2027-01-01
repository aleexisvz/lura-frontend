import { AppRouter } from "@/app/router";
import { ServerWakeNotice } from "@/components/ServerWakeNotice";
import { AuthProvider } from "@/features/auth/AuthContext";
import { MangaUploadProvider } from "@/features/admin/hooks/useMangaUpload";

export function App() {
  return (
    <AuthProvider>
      <ServerWakeNotice />
      <MangaUploadProvider>
        <AppRouter />
      </MangaUploadProvider>
    </AuthProvider>
  );
}

