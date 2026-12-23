// core/token.ts

export enum TokenType {
  HeaderKey = "HeaderKey",
  HeaderValue = "HeaderValue",
  SectionHeader = "SectionHeader",
  ChordLine = "ChordLine",
  StrumLine = "StrumLine",
  StringPrefix = "StringPrefix", // e|, B|, G|, D|, A|, E|
  FretNumber = "FretNumber",     // 0-24
  HammerOn = "HammerOn",         // h
  PullOff = "PullOff",           // p
  SlideUp = "SlideUp",           // /
  SlideDown = "SlideDown",       // \
  HarmonicOpen = "HarmonicOpen", // <
  HarmonicClose = "HarmonicClose", // >
  Slap = "Slap",                 // X
  MutedPluck = "MutedPluck",     // x (reserved)
  BarLine = "BarLine",           // |
  Dash = "Dash",                 // -
  Whitespace = "Whitespace",
  NewLine = "NewLine",
  Unknown = "Unknown",
  EOF = "EOF"
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number; // 0-based character index on the line
}