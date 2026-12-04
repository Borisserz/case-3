/** Liber desk: edit one report heading → TeX section patch. */

export type HeadingEditRequest = {
  headingIndex: number;
  text: string;
};

/** Liber desk: insert a new section/subsection into the report TeX. */
export type HeadingInsertRequest = {
  text: string;
  afterParagraphIndex?: number;
  afterHeadingIndex?: number;
  /** 1=section, 2=subsection, 3=subsubsection; omit → backend infers. */
  level?: number;
};
