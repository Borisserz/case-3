/** Media lightbox & Source tab body for ArtifactRail. */

import { sourceApi } from "../../api/endpoints";
import type { SourceAttachment } from "../../domain/liberTypes";
import { sourceRailView } from "../../domain/sourceRead";
import type { ActiveArtifact, ArtifactTab } from "./ArtifactRail";
import { SourceOriginCard } from "./SourceOriginCard";
import { SourcePane } from "./SourcePane";

type Props = {
  artifact: ActiveArtifact;
  tab: ArtifactTab;
  isMedia: boolean;
  isUserPhoto: boolean;
  showDiagramSurface: boolean;
  originDocs: SourceAttachment[];
  displaySource: string;
  displaySourceTitle: string;
  sourceFileName?: string;
  sourceEditable: boolean;
  sourceAsDocument: boolean;
  reportSourceDoc: SourceAttachment | null;
  onSourceTextChange?: (next: string) => void;
  onOpenSourceDoc?: (docs: SourceAttachment[], index: number) => void;
};

export function ArtifactMediaBody({
  artifact,
  tab,
  isMedia,
  isUserPhoto,
  showDiagramSurface,
  originDocs,
  displaySource,
  displaySourceTitle,
  sourceFileName,
  sourceEditable,
  sourceAsDocument,
  reportSourceDoc,
  onSourceTextChange,
  onOpenSourceDoc,
}: Props) {
  return (
    <>
      {isMedia && artifact.kind === "media" ? (
        <div className="artifact-rail-media">
          <div className="artifact-rail-media-header">
            <p className="artifact-rail-media-caption">{artifact.title}</p>
            {artifact.url ? (
              <a
                className="artifact-rail-media-link"
                href={artifact.url}
                target="_blank"
                rel="noopener noreferrer"
                download={isUserPhoto ? artifact.title : undefined}
              >
                Открыть оригинал ↗
              </a>
            ) : null}
          </div>
          <div className="artifact-rail-media-img-wrap">
            <img
              className="artifact-rail-media-img"
              src={artifact.url}
              alt={artifact.title}
            />
          </div>
        </div>
      ) : null}

      {!showDiagramSurface && tab === "source" && originDocs.length > 0 ? (
        <div className="source-origin-stage">
          {originDocs.map((doc, index) => (
            <SourceOriginCard
              key={`${doc.fileName || doc.title}-${index}`}
              doc={doc}
              onOpen={() => onOpenSourceDoc?.(originDocs, index)}
            />
          ))}
        </div>
      ) : null}

      {!showDiagramSurface &&
      tab === "source" &&
      (originDocs.length === 0 || displaySource.trim()) ? (
        <SourcePane
          title={displaySourceTitle}
          text={displaySource}
          hideTitle={originDocs.length > 0}
          fileName={sourceFileName}
          editable={sourceEditable && !sourceAsDocument}
          onTextChange={onSourceTextChange}
          viewMode={sourceRailView(displaySource, sourceAsDocument)}
          previewUrl={
            artifact.kind === "source"
              ? artifact.previewUrl
              : reportSourceDoc
                ? reportSourceDoc.previewUrl ||
                  (reportSourceDoc.ingestId
                    ? sourceApi.previewUrl(reportSourceDoc.ingestId)
                    : null)
                : null
          }
          originalUrl={
            artifact.kind === "source"
              ? artifact.originalUrl
              : reportSourceDoc
                ? reportSourceDoc.originalUrl ||
                  (reportSourceDoc.ingestId
                    ? sourceApi.originalUrl(reportSourceDoc.ingestId)
                    : null)
                : null
          }
          format={
            artifact.kind === "source"
              ? artifact.format
              : reportSourceDoc?.format
          }
        />
      ) : null}
    </>
  );
}
