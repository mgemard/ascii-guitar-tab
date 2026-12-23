import { Token, TokenType } from "./token";
import {
  TabFile,
  TabMetadata,
  TabSection,
  TabSystem,
  TabString,
  TabMeasure,
  TabEvent,
  ArticulationStep,
  StrumMarker
} from "./ast";

export class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): TabFile {
    const metadata: TabMetadata = {
      title: "",
      artist: "",
      arranger: "",
      transcriber: "",
      date: "",
      original: "",
      performance: "",
      tuning: ["E2", "A2", "D3", "G3", "B3", "E4"],
      capo: 0,
      tempo: 120,
      timeSignature: { numerator: 4, denominator: 4 }
    };

    const sections: TabSection[] = [];
    let currentSection: TabSection = { name: "Default", systems: [] };
    let pendingChordLine: { text: string; line: number } | undefined;
    let pendingStrumMarkers: StrumMarker[] = [];

    while (!this.isAtEnd()) {
      const token = this.peek();

      if (token.type === TokenType.NewLine) {
        this.advance();
        continue;
      }

      if (token.type === TokenType.HeaderKey) {
        this.parseHeaderEntry(metadata);
        continue;
      }

      if (token.type === TokenType.SectionHeader) {
        if (currentSection.systems.length > 0 || currentSection.name !== "Default") {
          sections.push(currentSection);
        }
        currentSection = { name: token.value, systems: [] };
        pendingChordLine = undefined;
        pendingStrumMarkers = [];
        this.advance();
        continue;
      }

      if (token.type === TokenType.ChordLine) {
        pendingChordLine = { text: token.value, line: token.line };
        this.advance();
        continue;
      }

      if (token.type === TokenType.StrumLine) {
        pendingStrumMarkers = this.extractStrumMarkers(token.value);
        this.advance();
        continue;
      }

      if (token.type === TokenType.StringPrefix) {
        const system = this.parseSystem(pendingChordLine, pendingStrumMarkers);
        currentSection.systems.push(system);
        pendingChordLine = undefined;
        pendingStrumMarkers = [];
        continue;
      }

      this.advance();
    }

    if (currentSection.systems.length > 0) {
      sections.push(currentSection);
    }

    return { metadata, sections };
  }

  private parseHeaderEntry(metadata: TabMetadata) {
    const keyToken = this.advance();
    const key = keyToken.value.toLowerCase();
    const val = this.peek().type === TokenType.HeaderValue ? this.advance().value : "";

    switch (key) {
      case "title": metadata.title = val; break;
      case "artist": metadata.artist = val; break;
      case "arranger": metadata.arranger = val; break;
      case "transcriber": metadata.transcriber = val; break;
      case "date": metadata.date = val; break;
      case "original": metadata.original = val; break;
      case "performance": metadata.performance = val; break;
      case "tuning":
        if (val) metadata.tuning = val.split(/\s+/);
        break;
      case "capo":
        metadata.capo = parseInt(val, 10) || 0;
        break;
      case "tempo":
        metadata.tempo = parseFloat(val) || 120;
        break;
      case "time": {
        const [num, den] = val.split("/").map(Number);
        if (num > 0 && den > 0) {
          metadata.timeSignature = { numerator: num, denominator: den };
        }
        break;
      }
    }
  }

  private extractStrumMarkers(line: string): StrumMarker[] {
    const markers: StrumMarker[] = [];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === "↓" || ch === "D") {
        markers.push({ direction: "down", column: col });
      } else if (ch === "↑" || ch === "U") {
        markers.push({ direction: "up", column: col });
      }
    }
    return markers;
  }

  private parseSystem(
    chordLine: { text: string; line: number } | undefined,
    strumMarkers: StrumMarker[]
  ): TabSystem {
    const strings: TabString[] = [];

    while (!this.isAtEnd()) {
      if (this.peek().type === TokenType.NewLine) {
        this.advance();
        if (this.peek().type !== TokenType.StringPrefix) break;
      }
      if (this.peek().type !== TokenType.StringPrefix) break;
      strings.push(this.parseStringLine());
    }

    return { chordLine, strumMarkers, strings };
  }

  private parseStringLine(): TabString {
    const prefixToken = this.advance(); // StringPrefix ('e', 'B', etc.)
    const measures: TabMeasure[] = [];

    // Consume opening '|'
    let measureStartCol = prefixToken.column + 1;
    if (this.peek().type === TokenType.BarLine) {
      measureStartCol = this.advance().column + 1;
    }

    let currentEvents: TabEvent[] = [];
    let measureIndex = 0;

    while (!this.isAtEnd() && this.peek().type !== TokenType.NewLine) {
      const token = this.peek();

      if (token.type === TokenType.BarLine) {
        const barToken = this.advance();
        const width = barToken.column - measureStartCol;
        if (width > 0) {
          measures.push({
            index: measureIndex++,
            startColumn: measureStartCol,
            width,
            events: currentEvents
          });
        }
        measureStartCol = barToken.column + 1;
        currentEvents = [];
        continue;
      }

      const event = this.parseMeasureEvent(measureStartCol);
      if (event) {
        currentEvents.push(event);
      } else {
        this.advance();
      }
    }

    return { name: prefixToken.value, measures };
  }

  private parseMeasureEvent(measureStartCol: number): TabEvent | null {
    const token = this.peek();

    // Natural Harmonic: <12> (anchored on first digit '1')
    if (token.type === TokenType.HarmonicOpen) {
      this.advance(); // '<'
      if (this.peek().type === TokenType.FretNumber) {
        const numToken = this.advance();
        if (this.peek().type === TokenType.HarmonicClose) {
          this.advance(); // '>'
        }
        return {
          type: "Harmonic",
          fret: parseInt(numToken.value, 10),
          localColumn: numToken.column - measureStartCol
        };
      }
      return null;
    }

    // Finger slap: X
    if (token.type === TokenType.Slap) {
      this.advance();
      return {
        type: "Slap",
        localColumn: token.column - measureStartCol
      };
    }

    // Fretted Note + optional chained articulations (e.g., 3h5p3, 4/5\3)
    if (token.type === TokenType.FretNumber) {
      const startNum = this.advance();
      const chain: ArticulationStep[] = [];

      while (!this.isAtEnd()) {
        const next = this.peek();
        if (
          next.type === TokenType.HammerOn ||
          next.type === TokenType.PullOff ||
          next.type === TokenType.SlideUp ||
          next.type === TokenType.SlideDown
        ) {
          const op = this.advance();
          if (this.peek().type === TokenType.FretNumber) {
            const target = this.advance();
            chain.push({
              type: op.type as ArticulationStep["type"],
              targetFret: parseInt(target.value, 10),
              localColumn: target.column - measureStartCol
            });
          } else {
            break;
          }
        } else {
          break;
        }
      }

      return {
        type: "Note",
        fret: parseInt(startNum.value, 10),
        localColumn: startNum.column - measureStartCol,
        chain
      };
    }

    return null;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private advance(): Token {
    return this.tokens[this.pos++];
  }

  private isAtEnd(): boolean {
    return this.peek().type === TokenType.EOF;
  }
}