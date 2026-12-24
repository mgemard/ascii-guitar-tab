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

const ARTICULATION_TYPES = new Set<TokenType>([
  TokenType.HammerOn,
  TokenType.PullOff,
  TokenType.SlideUp,
  TokenType.SlideDown
]);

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

    let measureStartCol = prefixToken.column + 1;
    if (this.peek().type === TokenType.BarLine) {
      measureStartCol = this.advance().column + 1;
    }

    let measureTokens: Token[] = [];
    let measureIndex = 0;
    let lastEndCol = measureStartCol;

    while (!this.isAtEnd() && this.peek().type !== TokenType.NewLine) {
      const token = this.peek();

      if (token.type === TokenType.BarLine) {
        const barToken = this.advance();
        const measure = this.buildMeasure(
          measureIndex++,
          measureStartCol,
          barToken.column,
          measureTokens
        );
        if (measure) {
          measures.push(measure);
        }

        measureStartCol = barToken.column + 1;
        lastEndCol = barToken.column + 1;
        measureTokens = [];
        continue;
      }

      lastEndCol = token.column + token.value.length;
      measureTokens.push(this.advance());
    }

    // Flush final measure if line ends without a closing '|'
    if (measureTokens.length > 0) {
      const measure = this.buildMeasure(
        measureIndex++,
        measureStartCol,
        lastEndCol,
        measureTokens
      );
      if (measure) {
        measures.push(measure);
      }
    }

    return { name: prefixToken.value, measures };
  }

  private buildMeasure(
    index: number,
    rawStartCol: number,
    barCol: number,
    measureTokens: Token[]
  ): TabMeasure | null {
    if (barCol <= rawStartCol) return null;

    const first = measureTokens[0];
    const last = measureTokens[measureTokens.length - 1];

    // Ignore only a single outer padding dash at each end; keep articulations/numbers.
    const trimLeading = first?.type === TokenType.Dash ? 1 : 0;
    const trimTrailing = last?.type === TokenType.Dash ? 1 : 0;

    const startColumn = rawStartCol + trimLeading;
    const endColumn = barCol - trimTrailing;
    const width = endColumn - startColumn;
    if (width <= 0) return null;

    const innerTokens = measureTokens.slice(
      trimLeading,
      measureTokens.length - trimTrailing
    );

    const events = this.parseMeasureEvents(innerTokens, startColumn);
    return { index, startColumn, width, events };
  }

  private parseMeasureEvents(tokens: Token[], measureStartCol: number): TabEvent[] {
    const events: TabEvent[] = [];
    let i = 0;

    while (i < tokens.length) {
      const token = tokens[i];

      // Natural Harmonic: <12> (anchored on first digit)
      if (token.type === TokenType.HarmonicOpen) {
        i++; // '<'
        if (i < tokens.length && tokens[i].type === TokenType.FretNumber) {
          const numToken = tokens[i++];
          if (i < tokens.length && tokens[i].type === TokenType.HarmonicClose) {
            i++; // '>'
          }
          events.push({
            type: "Harmonic",
            fret: parseInt(numToken.value, 10),
            localColumn: numToken.column - measureStartCol
          });
        }
        continue;
      }

      // Finger slap: X
      if (token.type === TokenType.Slap) {
        i++;
        events.push({
          type: "Slap",
          localColumn: token.column - measureStartCol
        });
        continue;
      }

      // Leading articulation (e.g., h1, p3, /5, \3) from previous measure
      if (ARTICULATION_TYPES.has(token.type)) {
        const op = tokens[i++];
        const chain: ArticulationStep[] = [];
        let fret = 0;
        let localColumn = op.column - measureStartCol;

        if (i < tokens.length && tokens[i].type === TokenType.FretNumber) {
          const target = tokens[i++];
          fret = parseInt(target.value, 10);
          localColumn = target.column - measureStartCol;
          chain.push({
            type: op.type as ArticulationStep["type"],
            targetFret: fret,
            localColumn
          });
        }

        this.appendArticulationChain(tokens, measureStartCol, chain, () => i, (next) => {
          i = next;
        });

        events.push({
          type: "Note",
          fret,
          localColumn,
          chain
        });
        continue;
      }

      // Fretted Note + optional chained articulations (e.g., 3h5p3, 4/5\3)
      if (token.type === TokenType.FretNumber) {
        const startNum = tokens[i++];
        const chain: ArticulationStep[] = [];

        this.appendArticulationChain(tokens, measureStartCol, chain, () => i, (next) => {
          i = next;
        });

        events.push({
          type: "Note",
          fret: parseInt(startNum.value, 10),
          localColumn: startNum.column - measureStartCol,
          chain
        });
        continue;
      }

      i++;
    }

    return events;
  }

  private appendArticulationChain(
    tokens: Token[],
    measureStartCol: number,
    chain: ArticulationStep[],
    getIndex: () => number,
    setIndex: (next: number) => void
  ) {
    let i = getIndex();
    while (i < tokens.length && ARTICULATION_TYPES.has(tokens[i].type)) {
      const op = tokens[i++];
      if (i < tokens.length && tokens[i].type === TokenType.FretNumber) {
        const target = tokens[i++];
        chain.push({
          type: op.type as ArticulationStep["type"],
          targetFret: parseInt(target.value, 10),
          localColumn: target.column - measureStartCol
        });
      } else {
        break;
      }
    }
    setIndex(i);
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