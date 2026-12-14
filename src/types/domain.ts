export type Role = "USER" | "ADMIN";

export type SessionUser = {
  role: Role;
  email?: string;
  sub?: string;
};

export type UserProfile = {
  id: string;
  email: string;
  username: string;
  role: Role;
  createdAt: string;
  profileImageUrl: string | null;
  readingXpTotal: number;
  readingLevel: number;
};

export type UserSearchResult = {
  id: string;
  username: string;
  profileImageUrl: string | null;
  readingLevel: number;
  readingXpTotal: number;
};

export type PublicUserProfile = {
  id: string;
  username: string;
  role: Role;
  createdAt: string;
  profileImageUrl: string | null;
  readingXpTotal: number;
  readingLevel: number;
  stats: ReadingStats;
  recentSeries: RecentSeriesResponse;
  continueReading: ContinueReadingItem[];
};

export type RecentReader = {
  id: string;
  username: string;
  profileImageUrl: string | null;
  readingLevel: number;
  readingXpTotal: number;
  lastReadAt: string;
};

export type TagScope = "MANGA" | "BOOK";

export type Tag = {
  id: string;
  scope: TagScope;
  name: string;
  slug: string;
};

// A light novel is stored and read like a manga, only from left to right.
export type MangaKind = "MANGA" | "LIGHT_NOVEL";

export type Manga = {
  id: string;
  kind: MangaKind;
  title: string;
  titleKanji?: string | null;
  author?: string | null;
  description?: string;
  tags: Tag[];
  categories: string[];
  coverUrl: string | null;
  status?: "EN_EMISION" | "FINALIZADO";
  latestVolume?: Volume | null;
  createdAt?: string;
};

export type MangaWithLatest = Manga;

export type MangaRankingItem = {
  rank: number;
  readersCount: number;
  manga: Manga;
};

export type Volume = {
  id: string;
  mangaId?: string;
  title: string;
  number: number;
  status?: "UPLOADING" | "READY";
  pagesCount?: number;
  coverUrl: string | null;
};

export type MangaPage = {
  pageNumber: number;
  imageUrl: string;
};

export type MangaProgress = {
  mangaId: string;
  volumeId: string;
  pageNumber: number;
  completed?: boolean;
  volumeCompleted?: boolean;
};

export type ContinueReadingItem = {
  contentType?: "MANGA" | "BOOK";
  // Only for MANGA content: light novels are read as manga.
  kind?: MangaKind;
  bookId?: string;
  title?: string;
  chapterLabel?: string;
  mangaId: string;
  volumeId: string;
  pageNumber: number;
  mangaTitle?: string;
  volumeTitle?: string;
  volumeNumber?: number;
  totalPages?: number;
  progressPercent?: number;
  coverUrl?: string | null;
  updatedAt?: string;
};

export type ReadingStats = {
  totalSessions: number;
  totalMinutes: number;
  totalSeconds: number;
  totalPagesRead: number;
  totalVolumesRead: number;
  totalChaptersRead: number;
  totalMangasRead: number;
  totalSeriesRead: number;
  totalLightNovelVolumesRead: number;
  totalLightNovelsRead: number;
  totalBooksRead: number;
  readingLevel: number;
  readingXpTotal: number;
  xpInLevel: number;
  xpToNextLevel: number;
  xpProgressPercent: number;
  isHotWeekend?: boolean;
  xpMultiplier?: number;
  activeXpEvent?: string | null;
  xpPerMinute?: number;
  mangaSeconds?: number;
  bookSeconds?: number;
  mangaPagesRead?: number;
  bookPagesRead?: number;
};

export type RecentSeriesItem = {
  contentId: string;
  title: string;
  coverUrl: string | null;
  lastStartedAt: string;
};

export type RecentSeriesResponse = {
  manga: RecentSeriesItem[];
  lightNovels: RecentSeriesItem[];
  books: RecentSeriesItem[];
};

export type Book = {
  id: string;
  title: string;
  author?: string | null;
  description?: string | null;
  tags: Tag[];
  categories: string[];
  coverUrl: string | null;
  epubUrl?: string | null;
  hasEpub?: boolean;
  language?: string | null;
  readingDirection?: "DEFAULT" | "LTR" | "RTL";
  readerStatus?: "PROCESSING" | "READY" | "FAILED";
  processingError?: string | null;
};

export type BookReaderMode = "PAGINATED" | "SCROLL";

export type BookReaderPreferences = {
  mode: BookReaderMode;
  theme: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  textAlign: string;
  pageWidth: number;
};

export type BookSpineItem = {
  id: string;
  sectionId: string;
  href: string;
  mediaType: string;
  label: string;
  order: number;
};

export type BookTocItem = {
  id: string;
  label: string;
  href: string;
  sectionId: string | null;
  anchor: string | null;
  order: number;
};

export type BookReadManifest = {
  book: Book;
  readingDirection: "DEFAULT" | "LTR" | "RTL";
  resourcesBaseUrl: string;
  epubUrl: string;
  toc: BookTocItem[];
  spine: BookSpineItem[];
  defaultPreferences: BookReaderPreferences;
};

export type BookProgress = {
  bookId: string;
  spineIndex: number;
  sectionHref: string;
  locator: string;
  progressPercent: number;
  currentPage?: number;
  totalPages?: number;
  title?: string;
  coverUrl?: string | null;
  chapterTitle?: string;
  completed?: boolean;
  completedAt?: string | null;
  updatedAt: string;
};

export type BookRankingItem = {
  rank: number;
  readersCount: number;
  book: Book;
};

export type UserRankingItem = {
  rank: number;
  id: string;
  username: string;
  role: "USER" | "ADMIN";
  profileImageUrl: string | null;
  readingLevel: number;
  readingXpTotal: number;
  readingTimeTotalSeconds: number;
};

// Plan that says which volume each chapter of a series downloaded by chapters belongs to.
export type VolumePlanStatus = "complete" | "missing_extras" | "partial" | "estimated";

export type VolumePlanAssignment = "exact" | "base" | "interpolated" | "estimated";

export type VolumePlanVolume = {
  number: number;
  status: VolumePlanStatus;
  isLastKnown: boolean;
  missingChapters: string[];
  chapters: { chapter: string; assignment: VolumePlanAssignment }[];
};

export type VolumePlanWarning = {
  code: string;
  severity: "info" | "warning";
  message: string;
};

export type VolumePlan = {
  source: "mangadex" | "estimated" | "none";
  mangadex: { id: string; title: string; url: string } | null;
  progress: {
    anilist: {
      id: number;
      title: string;
      status: string | null;
      volumes: number | null;
      chapters: number | null;
    } | null;
    mangadexVolumesMapped: number;
    mangadexLastMappedChapter: string | null;
  };
  volumes: VolumePlanVolume[];
  unassignedChapters: string[];
  warnings: VolumePlanWarning[];
};
