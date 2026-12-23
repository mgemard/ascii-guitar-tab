// core/ast.ts

export interface TabMetadata {
  title: string;
  artist: string;
  arranger: string;
  transcriber: string;
  date: string;
  original: string;
  performance: string;
  tuning: string[]; // Low E to High e: ["E2", "A2", "D3", "G3", "B3", "E4"]
  capo: number;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
}

export interface TabFile {
  metadata: TabMetadata;
  sections: TabSection[];
}

export interface TabSection {
  name: string;
  systems: TabSystem[];
}

export interface TabSystem {
  chordLine?: { text: string; line: number };
  strumMarkers: StrumMarker[];
  strings: TabString[]; // Ordered top-to-bottom: e, B, G, D, A, E
}

export interface StrumMarker {
  direction: "down" | "up";
  column: number; // Global line column index
}

export interface TabString {
  name: string; // "e" | "B" | "G" | "D" | "A" | "E"
  measures: TabMeasure[];
}

export interface TabMeasure {
  index: number;
  startColumn: number; // Column immediately after opening '|'
  width: number;       // Character width W excluding '|'
  events: TabEvent[];
}

export type TabEvent =
  | NoteEvent
  | HarmonicEvent
  | SlapEvent;

export interface BaseEvent {
  localColumn: number; // Digit-anchored offset c inside measure (0 <= c < W)
}

export interface ArticulationStep {
  type: "HammerOn" | "PullOff" | "SlideUp" | "SlideDown";
  targetFret: number;
  localColumn: number; // Digit-anchored column of targetFret
}

export interface NoteEvent extends BaseEvent {
  type: "Note";
  fret: number;
  chain: ArticulationStep[]; // Supports chained legato like 3h5p3 or 4/5\3
}

export interface HarmonicEvent extends BaseEvent {
  type: "Harmonic";
  fret: number; // Column anchored on first digit inside <12>
}

export interface SlapEvent extends BaseEvent {
  type: "Slap"; // 'X'
}