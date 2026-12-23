// audio/tonePlayer.ts

import * as Tone from "tone";
import { Lexer } from "../core/lexer";
import { Parser } from "../core/parser";
import { TabFile } from "../core/ast";

interface ScheduledVoice {
  stringIndex: number; // 0 = high e, 5 = low E
  startBeat: number;
  endBeat: number;
  midiNote: number;
  isHarmonic: boolean;
  glides: { beat: number; midiNote: number; isSlide: boolean }[];
}

interface ScheduledSlap {
  beat: number;
}

export function parseAsciiTab(source: string): TabFile {
  const tokens = new Lexer(source).tokenize();
  return new Parser(tokens).parse();
}

export class ToneTabPlayer {
  private stringSynths: Tone.MonoSynth[] = [];
  private slapNoise: Tone.NoiseSynth;
  private slapBody: Tone.MembraneSynth;

  constructor() {
    // 6 independent monophonic string voices for true polyphonic fingerstyle sustain
    for (let i = 0; i < 6; i++) {
      const synth = new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        envelope: {
          attack: 0.008,
          decay: 1.8,
          sustain: 0.15,
          release: 0.25
        },
        filterEnvelope: {
          attack: 0.005,
          decay: 0.4,
          sustain: 0.2,
          baseFrequency: 350,
          octaves: 3
        }
      }).toDestination();
      synth.volume.value = -6;
      this.stringSynths.push(synth);
    }

    // Finger slap ('X') percussion
    this.slapNoise = new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.07, sustain: 0 }
    }).toDestination();
    this.slapNoise.volume.value = -10;

    this.slapBody = new Tone.MembraneSynth({
      pitchDecay: 0.02,
      octaves: 3,
      envelope: { attack: 0.001, decay: 0.1, sustain: 0 }
    }).toDestination();
    this.slapBody.volume.value = -8;
  }

  public async play(tab: TabFile) {
    await Tone.start();
    this.stop();

    const { voices, slaps, totalBeats } = this.compileTimeline(tab);
    const secondsPerBeat = 60 / tab.metadata.tempo;
    const now = Tone.now() + 0.1;

    // Schedule each string voice
    for (const v of voices) {
      const synth = this.stringSynths[v.stringIndex];
      const startTime = now + v.startBeat * secondsPerBeat;
      const duration = Math.max(0.05, (v.endBeat - v.startBeat) * secondsPerBeat);
      const startFreq = Tone.Frequency(v.midiNote, "midi").toFrequency();

      synth.triggerAttackRelease(startFreq, duration, startTime);

      // Schedule hammer-ons, pull-offs, and slides
      for (const glide of v.glides) {
        const glideTime = now + glide.beat * secondsPerBeat;
        const targetFreq = Tone.Frequency(glide.midiNote, "midi").toFrequency();
        if (glide.isSlide) {
          synth.frequency.setValueAtTime(synth.frequency.value, glideTime - 0.03);
          synth.frequency.linearRampToValueAtTime(targetFreq, glideTime + 0.03);
        } else {
          synth.frequency.setValueAtTime(targetFreq, glideTime);
        }
      }
    }

    // Schedule deduplicated finger slaps ('X')
    for (const slap of slaps) {
      const slapTime = now + slap.beat * secondsPerBeat;
      this.slapNoise.triggerAttackRelease("32n", slapTime);
      this.slapBody.triggerAttackRelease("G1", "32n", slapTime);
    }

    return new Promise<void>((resolve) => {
      setTimeout(resolve, (totalBeats * secondsPerBeat + 0.5) * 1000);
    });
  }

  public stop() {
    for (const synth of this.stringSynths) {
      synth.triggerRelease();
    }
  }

  private compileTimeline(tab: TabFile) {
    const beatsPerMeasure = tab.metadata.timeSignature.numerator;
    // Tuning in metadata is low-to-high ["E2","A2","D3","G3","B3","E4"]; reverse for 0=e..5=E
    const highToLowTuning = [...tab.metadata.tuning].reverse();
    const openMidi = highToLowTuning.map((note) => Tone.Frequency(note).toMidi());

    const rawEvents: {
      stringIndex: number;
      beat: number;
      globalColumn: number;
      systemIdx: number;
      measureIdx: number;
      type: "Note" | "Harmonic" | "Slap";
      fret?: number;
      chain?: { beat: number; fret: number; isSlide: boolean }[];
    }[] = [];

    const strumLookup = new Map<string, "down" | "up">();
    let measureCursor = 0;
    let systemIdx = 0;

    for (const section of tab.sections) {
      for (const system of section.systems) {
        for (const marker of system.strumMarkers) {
          strumLookup.set(`${systemIdx}:${marker.column}`, marker.direction);
        }

        const measureCount = system.strings[0]?.measures.length ?? 0;

        for (let sIdx = 0; sIdx < Math.min(6, system.strings.length); sIdx++) {
          const tabString = system.strings[sIdx];

          for (const measure of tabString.measures) {
            const baseBeat = (measureCursor + measure.index) * beatsPerMeasure;

            for (const ev of measure.events) {
              const beat = baseBeat + (ev.localColumn / measure.width) * beatsPerMeasure;
              const globalColumn = measure.startColumn + ev.localColumn;

              if (ev.type === "Slap") {
                rawEvents.push({
                  stringIndex: sIdx,
                  beat,
                  globalColumn,
                  systemIdx,
                  measureIdx: measureCursor + measure.index,
                  type: "Slap"
                });
              } else if (ev.type === "Harmonic") {
                rawEvents.push({
                  stringIndex: sIdx,
                  beat,
                  globalColumn,
                  systemIdx,
                  measureIdx: measureCursor + measure.index,
                  type: "Harmonic",
                  fret: ev.fret
                });
              } else if (ev.type === "Note") {
                const chain = ev.chain.map((step) => ({
                  beat: baseBeat + (step.localColumn / measure.width) * beatsPerMeasure,
                  fret: step.targetFret,
                  isSlide: step.type === "SlideUp" || step.type === "SlideDown"
                }));

                rawEvents.push({
                  stringIndex: sIdx,
                  beat,
                  globalColumn,
                  systemIdx,
                  measureIdx: measureCursor + measure.index,
                  type: "Note",
                  fret: ev.fret,
                  chain
                });
              }
            }
          }
        }

        measureCursor += measureCount;
        systemIdx++;
      }
    }

    const totalBeats = measureCursor * beatsPerMeasure;

    // Deduplicate simultaneous 'X' slaps at the same beat
    const slapBeats = new Set<number>();
    for (const ev of rawEvents) {
      if (ev.type === "Slap") {
        slapBeats.add(Number(ev.beat.toFixed(4)));
      }
    }
    const slaps: ScheduledSlap[] = Array.from(slapBeats)
      .sort((a, b) => a - b)
      .map((beat) => ({ beat }));

    // Apply strum stagger (15ms per string converted to beats)
    const staggerBeats = (0.015 * tab.metadata.tempo) / 60;
    const voices: ScheduledVoice[] = [];

    for (let sIdx = 0; sIdx < 6; sIdx++) {
      const stringEvents = rawEvents
        .filter((e) => e.stringIndex === sIdx)
        .sort((a, b) => a.beat - b.beat);

      for (let i = 0; i < stringEvents.length; i++) {
        const curr = stringEvents[i];
        if (curr.type === "Slap") continue;

        // Polyphonic sustain: rings until next event on this string OR next bass-muting slap
        let endBeat = totalBeats;
        if (i + 1 < stringEvents.length) {
          endBeat = stringEvents[i + 1].beat;
        } else if (sIdx >= 3) {
          // Bass strings (D, A, E) are muted by subsequent finger slaps
          const nextSlap = slaps.find((s) => s.beat > curr.beat);
          if (nextSlap) endBeat = nextSlap.beat;
        }

        const strumDir = strumLookup.get(`${curr.systemIdx}:${curr.globalColumn}`);
        let strumOffset = 0;
        if (strumDir === "down") {
          strumOffset = (5 - sIdx) * staggerBeats; // Low E (5) first -> High e (0) last
        } else if (strumDir === "up") {
          strumOffset = sIdx * staggerBeats;       // High e (0) first -> Low E (5) last
        }

        const baseMidi = openMidi[sIdx] + (curr.fret ?? 0) + tab.metadata.capo;
        const glides = (curr.chain ?? []).map((step) => ({
          beat: step.beat,
          midiNote: openMidi[sIdx] + step.fret + tab.metadata.capo,
          isSlide: step.isSlide
        }));

        voices.push({
          stringIndex: sIdx,
          startBeat: curr.beat + strumOffset,
          endBeat,
          midiNote: baseMidi,
          isHarmonic: curr.type === "Harmonic",
          glides
        });
      }
    }

    return { voices, slaps, totalBeats };
  }
}
