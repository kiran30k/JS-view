// NOTE: Keep this file in sync with electron/types/jsview.ts.
export type OutputId = 'projector1' | 'projector2' | 'obs';

export type SyncMode = 'independent' | 'projector_sync' | 'full_sync';

export type NavSection =
  | 'dashboard'
  | 'bible'
  | 'songs'
  | 'presentations'
  | 'media'
  | 'announcements'
  | 'backgrounds'
  | 'screens'
  | 'obs'
  | 'planner'
  | 'settings'
  | 'about';

export interface SlideContent {
  id: string;
  sourceType: 'song' | 'bible' | 'presentation' | 'announcement' | 'media' | 'custom';
  sourceId?: string | number;
  title: string;
  subtitle?: string;
  body: string;
  reference?: string;
  language?: 'te' | 'en' | 'roman-te' | 'bilingual';
  mediaPath?: string;
  mediaType?: 'image' | 'video' | 'audio';
  lowerThird?: boolean;
}

export interface OutputStyle {
  fontFamily: string;
  fontSize: number;
  textColor: string;
  accentColor: string;
  backgroundColor: string;
  backgroundType: 'solid' | 'gradient' | 'image' | 'video' | 'transparent';
  backgroundValue: string;
  textAlign: 'left' | 'center' | 'right';
  verticalAlign: 'top' | 'middle' | 'bottom';
  lineSpacing: number;
  showReference: boolean;
  textShadow: boolean;
  obsPosition: 'center' | 'lower-third' | 'top';
  obsBoxBg: string;
  obsBgMode?: 'transparent' | 'background';
  obsBrightness?: number;
  obsOpacity?: number;
  obsBlur?: number;
  obsOverlayDarkness?: number;
  obsMaxWidth?: number;
  obsTextOutline?: boolean;
  obsSeparateBg?: {
    song?: string;
    bible?: string;
    announcement?: string;
  };
}

export interface OutputState {
  id: OutputId;
  label: string;
  isLive: boolean;
  isBlack: boolean;
  isClear: boolean;
  isPaused: boolean;
  isFullscreen: boolean;
  monitorId: string | null;
  currentSlide: SlideContent | null;
  nextSlide: SlideContent | null;
  slideQueue: SlideContent[];
  queueIndex: number;
  style: OutputStyle;
  animations?: AnimationSettings;
}

export interface PhysicalDisplay {
  id: string;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
  connected: boolean;
}

export type CollectionStatus =
  | 'Complete'
  | 'Partially Imported'
  | 'Awaiting Verification'
  | 'Awaiting OCR Review'
  | 'Missing from Source'
  | 'Awaiting Authorization';

export interface Songbook {
  id: number;
  code: string;
  name: string;
  language: 'te' | 'en' | 'roman-te';
  expected_count: number | null;
  imported_count: number;
  authorization_status: CollectionStatus;
  source_notes: string;
  created_at: string;
}

export interface SongStanza {
  id?: number;
  song_id?: number;
  stanza_type: 'stanza' | 'chorus' | 'bridge' | 'ending';
  stanza_number: number;
  label: string;
  lyrics: string;
  sort_order: number;
  needs_ocr_review?: number;
  ocr_notes?: string;
}

export interface Song {
  id: number;
  songbook_id: number;
  songbook_name?: string;
  song_number: string;
  title: string;
  language: 'te' | 'en' | 'roman-te';
  full_lyrics: string;
  source_info: string;
  page_reference?: string;
  verification_status: CollectionStatus;
  needs_ocr_review: number;
  is_favourite?: number;
  stanzas?: SongStanza[];
  updated_at?: string;
}

export interface SongCompletenessReport {
  songbook_id: number;
  songbook_name: string;
  language: string;
  expected_count: number | null;
  found_in_source: number;
  imported_count: number;
  missing_numbers: string[];
  duplicate_numbers: string[];
  missing_titles: number;
  incomplete_lyrics: number;
  ocr_awaiting_review: number;
  authorization_status: CollectionStatus;
}

export type BibleTranslation = 'TE_OV' | 'KJV';

export interface BibleBook {
  id: number;
  translation: BibleTranslation;
  book_number: number;
  name: string;
  testament: 'OT' | 'NT';
  chapters_count: number;
}

export interface BibleVerse {
  id: number;
  translation: BibleTranslation;
  book_number: number;
  book_name?: string;
  chapter: number;
  verse: number;
  text: string;
  is_favourite?: number;
}

export interface BibleVerificationReport {
  translation: BibleTranslation;
  translationName: string;
  source: string;
  authorizationStatus: 'Authorized' | 'Awaiting Authorization';
  booksImported: number;
  chaptersImported: number;
  versesImported: number;
  missingBooks: number;
  verificationStatus: 'Verified' | 'Awaiting Verification' | 'Awaiting Authorization';
}

export interface PresentationSlide {
  id: number;
  presentation_id: number;
  sort_order: number;
  title: string;
  body: string;
  slide_type: 'text' | 'image' | 'video' | 'bible' | 'song';
  media_path?: string;
  background_value?: string;
  notes?: string;
}

export interface Presentation {
  id: number;
  title: string;
  description: string;
  slides?: PresentationSlide[];
  updated_at: string;
}

export interface MediaFile {
  id: number;
  name: string;
  file_path: string;
  media_type: 'image' | 'video' | 'audio';
  extension: string;
  folder: string;
  size_bytes: number;
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  description: string;
  event_date: string;
  event_time: string;
  event_location: string;
  image_path: string;
  template: 'classic' | 'modern' | 'lower-third' | 'urgent';
  created_at: string;
}

export interface BackgroundItem {
  id: number;
  name: string;
  category: 'worship' | 'bible' | 'lyrics' | 'programme' | 'solid' | 'gradient' | 'image' | 'video';
  value: string;
  is_builtin: number;
  is_favourite?: number;
  subtitle?: string;
}

export interface ServicePlanItem {
  id: string;
  item_type: 'prayer' | 'song' | 'bible' | 'presentation' | 'announcement' | 'sermon';
  title: string;
  subtitle?: string;
  reference_id?: number | string;
  slides?: SlideContent[];
}

export interface ServicePlan {
  id: number;
  title: string;
  service_date: string;
  items: ServicePlanItem[];
  updated_at: string;
}

export interface ObsConfig {
  host: string;
  port: number;
  password: string;
  overlayPort: number;
  autoConnect: boolean;
  connected: boolean;
  currentScene: string;
  scenes: string[];
  lastError?: string;
  overlayError?: string;
}

export interface ShortcutMap {
  nextSlide: string;
  prevSlide: string;
  blackScreen: string;
  exitFullscreen: string;
  search: string;
  save: string;
}

export type ProjectorTransitionType = 'none' | 'fade' | 'slide-up' | 'zoom-in';

export interface AnimationSettings {
  reduceAnimations: boolean;
  projectorTransition: ProjectorTransitionType;
  transitionDurationMs: number;
  overlayAnimationsEnabled: boolean;
}

export interface AppSettings {
  language: 'en' | 'te';
  theme: 'dark';
  autoSave: boolean;
  defaultSyncMode: SyncMode;
  teluguFont: string;
  englishFont: string;
  shortcuts: ShortcutMap;
  animations?: AnimationSettings;
  autoBackupEnabled?: boolean;
}

export interface AutoBackupEntry {
  name: string;
  path: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SessionSnapshot {
  savedAt: string;
  nav: NavSection;
  selectedOutput: OutputId;
  activePlanId?: number | null;
  outputs: Partial<
    Record<
      OutputId,
      {
        currentSlide: SlideContent | null;
        slideQueue: SlideContent[];
        queueIndex: number;
      }
    >
  >;
}
