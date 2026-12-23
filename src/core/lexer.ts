// core/lexer.ts

import { Token, TokenType } from "./token";

export class Lexer {
  private lines: string[];

  constructor(input: string) {
    this.lines = input.split(/\r?\n/);
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];
    let inHeader = true;

    for (let lineIdx = 0; lineIdx < this.lines.length; lineIdx++) {
      const line = this.lines[lineIdx];
      const trimmed = line.trim();

      if (trimmed.length === 0) {
        tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: 0 });
        continue;
      }

      // Header ends at first [Section] or first staff line (e|)
      if (inHeader) {
        if (/^\[.+\]$/.test(trimmed) || /^[eBGDAE]\|/.test(line)) {
          inHeader = false;
        } else if (line.includes(":")) {
          const colonIdx = line.indexOf(":");
          const key = line.slice(0, colonIdx).trim();
          const val = line.slice(colonIdx + 1).trim();
          tokens.push({ type: TokenType.HeaderKey, value: key, line: lineIdx, column: 0 });
          tokens.push({ type: TokenType.HeaderValue, value: val, line: lineIdx, column: colonIdx + 1 });
          tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: line.length });
          continue;
        }
      }

      // Section Header: [Intro]
      if (/^\[.+\]$/.test(trimmed)) {
        tokens.push({
          type: TokenType.SectionHeader,
          value: trimmed.slice(1, -1).trim(),
          line: lineIdx,
          column: line.indexOf("[")
        });
        tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: line.length });
        continue;
      }

      // Staff line: e|...
      if (/^[eBGDAE]\|/.test(line)) {
        this.tokenizeStaffLine(line, lineIdx, tokens);
        tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: line.length });
        continue;
      }

      // Strum row: contains only whitespace and ↑, ↓, D, U
      if (/^[\s↑↓DU]+$/.test(line) && /[↑↓DU]/.test(line)) {
        tokens.push({ type: TokenType.StrumLine, value: line, line: lineIdx, column: 0 });
        tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: line.length });
        continue;
      }

      // Otherwise, Chord / Annotation line above staff
      tokens.push({ type: TokenType.ChordLine, value: line, line: lineIdx, column: 0 });
      tokens.push({ type: TokenType.NewLine, value: "\n", line: lineIdx, column: line.length });
    }

    tokens.push({ type: TokenType.EOF, value: "", line: this.lines.length, column: 0 });
    return tokens;
  }

  private tokenizeStaffLine(line: string, lineIdx: number, tokens: Token[]) {
    tokens.push({ type: TokenType.StringPrefix, value: line[0], line: lineIdx, column: 0 });
    tokens.push({ type: TokenType.BarLine, value: "|", line: lineIdx, column: 1 });

    let col = 2;
    while (col < line.length) {
      const char = line[col];

      if (/[0-9]/.test(char)) {
        const start = col;
        let num = "";
        while (col < line.length && /[0-9]/.test(line[col])) {
          num += line[col];
          col++;
        }
        tokens.push({ type: TokenType.FretNumber, value: num, line: lineIdx, column: start });
        continue;
      }

      const map: Record<string, TokenType> = {
        "h": TokenType.HammerOn,
        "p": TokenType.PullOff,
        "/": TokenType.SlideUp,
        "\\": TokenType.SlideDown,
        "<": TokenType.HarmonicOpen,
        ">": TokenType.HarmonicClose,
        "X": TokenType.Slap,
        "x": TokenType.MutedPluck,
        "|": TokenType.BarLine,
        "-": TokenType.Dash
      };

      if (map[char]) {
        tokens.push({ type: map[char], value: char, line: lineIdx, column: col });
      } else if (char === " " || char === "\t") {
        tokens.push({ type: TokenType.Whitespace, value: char, line: lineIdx, column: col });
      } else {
        tokens.push({ type: TokenType.Unknown, value: char, line: lineIdx, column: col });
      }
      col++;
    }
  }
}