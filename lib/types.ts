export type BeatType = "action" | "dialogue" | "voiceover" | "transition";

export type HeadingTime = "DAY" | "NIGHT" | "DAWN" | "DUSK" | "UNKNOWN";

export type SourceChapter = {
  id: string;
  title: string;
};

export type ScreenplayCharacter = {
  id: string;
  name: string;
  role: string;
  description: string;
};

export type ScreenplayHeading = {
  location: string;
  time: HeadingTime;
  interior: boolean;
};

export type ScreenplayBeat = {
  type: BeatType;
  text: string;
  character?: string;
};

export type ScreenplayScene = {
  id: string;
  source_chapter_ids: string[];
  heading: ScreenplayHeading;
  summary: string;
  characters: string[];
  beats: ScreenplayBeat[];
};

export type ScreenplayAct = {
  id: string;
  title: string;
  purpose: string;
  scenes: ScreenplayScene[];
};

export type ScreenplayDocument = {
  schema_version: "1.0";
  title: string;
  source: {
    type: "novel";
    chapter_count: number;
    chapters: SourceChapter[];
  };
  logline: string;
  characters: ScreenplayCharacter[];
  screenplay: {
    acts: ScreenplayAct[];
  };
  notes: {
    adaptation_strategy: string;
    unresolved_items: string[];
  };
};
