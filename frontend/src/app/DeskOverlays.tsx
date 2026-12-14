/** Lazy-loaded overlays/modals for the desk shell (excluded from main bundle). */

import { lazy, Suspense } from "react";
import { FEATURES } from "../config/features";
import type {
  Health,
  PaletteInfo,
  SourceAttachment,
} from "../domain/liberTypes";
import type {
  DeckStyle,
  DeckThemePackInfo,
} from "../features/presentation/deckStyle";

const DeckStyleSheet = lazy(() =>
  import("../features/presentation/DeckStyleSheet").then((m) => ({
    default: m.DeckStyleSheet,
  })),
);
const DashboardReadModal = lazy(() =>
  import("../features/dashboard/DashboardReadModal").then((m) => ({
    default: m.DashboardReadModal,
  })),
);
const DashboardPickModal = lazy(() =>
  import("../features/dashboard/DashboardPickModal").then((m) => ({
    default: m.DashboardPickModal,
  })),
);
const SourceReadModal = lazy(() =>
  import("../features/report/SourceReadModal").then((m) => ({
    default: m.SourceReadModal,
  })),
);
const HelpModal = lazy(() =>
  import("../shared/HelpModal").then((m) => ({
    default: m.HelpModal,
  })),
);
const SettingsModal = lazy(() =>
  import("../shared/SettingsModal").then((m) => ({
    default: m.SettingsModal,
  })),
);

type CaptureDoc = { name: string; markdown: string; warnings?: string[] };

export type DeskOverlaysProps = {
  deckStyleOpen: boolean;
  deckStyle: DeckStyle;
  deckPacks: DeckThemePackInfo[];
  hasMessages: boolean;
  onChangeDeckStyle: (next: DeckStyle) => void;
  onCloseDeckStyle: () => void;
  onSaveDeckStyle: (next: DeckStyle) => void;

  dashboardOpen: boolean;
  onCloseDashboard: () => void;
  onDashboardShot: (docs: CaptureDoc[]) => void;
  openDashboardShots: { name: string }[];
  onRemoveDashboardShot: (index: number) => void;
  phraseViewer: string | null;
  onDashboardOpened: (url: string, mrt: string) => void;

  dashboardRead: { title: string; text: string } | null;
  onCloseDashboardRead: () => void;

  sourceReadDocs: SourceAttachment[] | null;
  sourceReadAt: number;
  onCloseSourceRead: () => void;
  onSaveSourceRead: (index: number, text: string) => void;

  helpOpen: boolean;
  onCloseHelp: () => void;

  settingsOpen: boolean;
  onCloseSettings: () => void;
  maxCharts: number;
  onMaxCharts: (n: number) => void;
  maxImages: number;
  onMaxImages: (n: number) => void;
  maxDiagrams: number;
  onMaxDiagrams: (n: number) => void;
  maxDiagramsCap: number;
  targetSlides: number;
  onTargetSlides: (n: number) => void;
  palettes: PaletteInfo[];
  chartPalette: string;
  onChartPalette: (p: string) => void;
  health: Health | null;
  paradeHint: string;
};

export function DeskOverlays(props: DeskOverlaysProps) {
  const {
    deckStyleOpen,
    deckStyle,
    deckPacks,
    hasMessages,
    onChangeDeckStyle,
    onCloseDeckStyle,
    onSaveDeckStyle,
    dashboardOpen,
    onCloseDashboard,
    onDashboardShot,
    openDashboardShots,
    onRemoveDashboardShot,
    phraseViewer,
    onDashboardOpened,
    dashboardRead,
    onCloseDashboardRead,
    sourceReadDocs,
    sourceReadAt,
    onCloseSourceRead,
    onSaveSourceRead,
    helpOpen,
    onCloseHelp,
    settingsOpen,
    onCloseSettings,
    maxCharts,
    onMaxCharts,
    maxImages,
    onMaxImages,
    maxDiagrams,
    onMaxDiagrams,
    maxDiagramsCap,
    targetSlides,
    onTargetSlides,
    palettes,
    chartPalette,
    onChartPalette,
    health,
    paradeHint,
  } = props;

  return (
    <Suspense fallback={null}>
      {deckStyleOpen ? (
        <DeckStyleSheet
          open
          style={deckStyle}
          packs={deckPacks}
          withTemplates={hasMessages}
          onChange={onChangeDeckStyle}
          onClose={onCloseDeckStyle}
          onSave={onSaveDeckStyle}
        />
      ) : null}

      {FEATURES.enableBi && dashboardOpen ? (
        <DashboardPickModal
          onClose={onCloseDashboard}
          onShot={onDashboardShot}
          shotCount={openDashboardShots.length}
          shots={openDashboardShots}
          onRemoveShot={onRemoveDashboardShot}
          viewerUrl={phraseViewer}
          onOpened={onDashboardOpened}
        />
      ) : null}

      {dashboardRead ? (
        <DashboardReadModal
          title={dashboardRead.title}
          text={dashboardRead.text}
          onClose={onCloseDashboardRead}
        />
      ) : null}

      {sourceReadDocs?.length ? (
        <SourceReadModal
          docs={sourceReadDocs}
          startIndex={sourceReadAt}
          onClose={onCloseSourceRead}
          onSave={onSaveSourceRead}
        />
      ) : null}

      {helpOpen ? <HelpModal open onClose={onCloseHelp} /> : null}

      {settingsOpen ? (
        <SettingsModal
          open
          onClose={onCloseSettings}
          maxCharts={maxCharts}
          onMaxCharts={onMaxCharts}
          maxImages={maxImages}
          onMaxImages={onMaxImages}
          maxDiagrams={maxDiagrams}
          onMaxDiagrams={onMaxDiagrams}
          maxDiagramsCap={maxDiagramsCap}
          targetSlides={targetSlides}
          onTargetSlides={onTargetSlides}
          palettes={palettes}
          chartPalette={chartPalette}
          onChartPalette={onChartPalette}
          health={health}
          paradeHint={
            health?.ok && (health.mode === "mock" || health.vision_ok)
              ? `Готово: ${paradeHint}`
              : `Сейчас: ${paradeHint}`
          }
        />
      ) : null}
    </Suspense>
  );
}
