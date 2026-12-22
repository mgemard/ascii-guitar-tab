# `.asciitab` Specification (v1.0)

`.asciitab` (also `.tab`) is a human-readable, machine-parseable plain-text tablature format designed for solo and fingerstyle guitar arrangements with deterministic audio synthesis.

---

## 1. File Structure & Encoding

* **Encoding:** UTF-8 (required to support directional strum arrows `↑` and `↓`).
* **Layout:** A file consists of two parts:
  1. **Header Block:** Optional `key: value` metadata at the top of the file.
  2. **Body Block:** One or more `[Section]` blocks containing 6-string tablature systems and optional annotation rows.

---

## 2. Header Block

The header begins at line 1 and ends immediately before the first `[Section]` header or the first tab staff line (`e|`). Blank lines inside the header are allowed for visual grouping and must be ignored by parsers.

### Syntax Rules
* Format: `key: value` (case-insensitive keys, split on the **first** colon `:` only so URLs containing `https://` are preserved intact).
* Leading and trailing whitespace around keys and values is trimmed.

### Standard Keys & Defaults

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `title` | String | `""` | Song title. |
| `artist` | String | `""` | Original artist or composer. |
| `arranger` | String | `""` | Person who arranged the piece for guitar. |
| `transcriber` | String | `""` | Person who wrote down the tab. |
| `date` | ISO Date | `""` | Transcription date in `YYYY-MM-DD` format. |
| `original` | URL | `""` | Link to the original song/recording. |
| `performance` | URL | `""` | Link to the guitarist's playthrough/cover video. |
| `tuning` | String | `E2 A2 D3 G3 B3 E4` | Open string pitches from lowest (`E`) to highest (`e`). |
| `capo` | Integer | `0` | Capo fret offset (`+N` semitones added to all played pitches). |
| `tempo` | Number | `120` | Playback speed in beats per minute (BPM). |
| `time` | String | `4/4` | Time signature (`numerator/denominator`). |

---

## 3. Sections & Tab Systems

### Section Headers
Sections are denoted by square brackets on their own line:
```asciitab
[Intro]
[Verse 1]
[Pre-Chorus]
[Chorus]
[Bridge]
[Outro]
```

### 3-Tier Tab System Layout
Each system consists of **6 required string lines** (`e|`, `B|`, `G|`, `D|`, `A|`, `E|`) and up to **2 optional annotation lines** directly above `e|`:

```asciitab
   C                  G                  Am                 F
       ↑       ↑          ↑       ↑          ↑       ↑          ↑       ↑
e|---------1---0----|---------1---0----|---------3-3-0----|---------1---0----|
B|-1---1-1-----1----|-0---1-1-----0----|---1-1-1-----1----|---1-1-1-----1----|
G|-0---0-------0----|-0---0-------0----|-2---2-------2----|-2---2-------2----|
D|-----2-------2----|-----0-------0----|-----2-------2----|-----3-------3----|
A|-3---X---3---X----|-2---X-------X----|-0---X---0---X----|-----X-------X----|
E|-----X-------X----|-3---X---3---X----|-----------------|-1---X---1---X----|
```

1. **Chord Row (Optional, Top):** Display-only chord labels (`C`, `G`, `Am`, `F`, `D`, `A`) aligned above measure starts. Ignored by the audio engine.
2. **Strum Row (Optional, Directly Above `e|`):** Contains only whitespace and strum markers (`↓`, `↑`, `D`, `U`).
   * `↓` or `D`: Downstroke (staggered low-to-high across active strings).
   * `↑` or `U`: Upstroke (staggered high-to-low across active strings).
3. **String Staff (Required, 6 Lines):**
   * Line prefixes from top to bottom: `e|`, `B|`, `G|`, `D|`, `A|`, `E|`.
   * Measures are delimited by vertical bars (`|`).

---

## 4. Note Tokens, Articulations & Percussion

### Playable Tokens

| Token | Meaning | Audio Behavior |
| :--- | :--- | :--- |
| `0`–`24` | Fretted note | Plays string pitch + `fret` + `capo` semitones. |
| `<12>` | Natural harmonic | Plays bell-like harmonic overtone at node fret + `capo`. |
| `h` | Hammer-on (e.g., `2h4`) | Legato transition upward without re-plucking. |
| `p` | Pull-off (e.g., `2p0`) | Legato transition downward without re-plucking. |
| `/` | Slide up (e.g., `4/5`) | Pitch glide upward to target fret. |
| `\` | Slide down (e.g., `5\3`) | Pitch glide downward to target fret. |
| `X` | Finger slap (percussion) | Triggers a snare-like percussive body/string slap and mutes ringing bass voices. |
| `-` | Timing spacer / sustain | Extends timeline; active notes continue ringing (polyphonic fingerstyle sustain) until the same string is played again or muted by `X`. |

*(Note: Lowercase `x` is reserved for future use as a muted-string pluck and is currently ignored.)*

---

## 5. Timing & Column-Alignment Rules

To keep multi-character tokens (`12`, `<12>`, `2h4p2`) visually natural without distorting rhythm:

1. **Digit-Anchored Positioning:**
   * Every pitched note's timestamp is anchored to the column index of its **first digit** (`0`–`9`), ignoring articulation prefixes/wrappers (`h`, `p`, `/`, `\`, `<`, `>`).
   * Example: In `3h5p3` and `<12>`, the events occur at the column indices of `3`, `5`, `3`, and `1` respectively.
   * Percussion (`X`) is anchored to the exact column index of `X`. If `X` appears on multiple strings in the same column, it triggers as a **single** slap event.

2. **Proportional Measure Timing:**
   * Measure width in characters is dynamic (e.g., 18 columns for standard bars, wider for bars containing `<12>`).
   * For any measure of character length $W$ (excluding bounding `|` bars) and time signature numerator $B$ (e.g., `4` in `4/4`), a token at local column index $c$ ($0 \le c < W$) occurs at beat offset:
     $$\text{beat} = \frac{c}{W} \times B$$

3. **Polyphonic Sustain (Fingerstyle Default):**
   * Notes ring naturally across dashes (`-`) and across measure boundaries (`|`) until:
     * A new note or articulation occurs on the **same string**, or
     * A finger slap (`X`) occurs on that string/voice.



<!-- # Header Section (Metadata)

title: Name of the song.
artist: Name of the artist/group.
tempo: Tempo in BPM (Beats Per Minute). Default value is 120.
tuning: Tuning of the guitar from lowest string to highest string. Default tuning is standard.
capo: Position of the capo on the guitar.
time: Time signature (Beats per bar/type or beat).

Example

title: Stairway to Heaven
artist: Led Zeppelin
tempo: 120
tuning: E A D G B E
capo: 2
time: 4/4

# Body Section (Tablature)

## Tablature representation

We will take this for example :

e|-----------------------------------|-----------------------------------|
B|-1---------1-----0---------0-------|-3---------3-----1---------1-------|
G|-------0-------0-------0-------0---|-------0-------0-------0-------0---|
D|-----2-------2-------2-------2-----|-----2-------2-------2-------2-----|
A|-3-------3-------3-------3---------|-3-------3-------3-------3---------|
E|-----------------------------------|-----------------------------------|

The letters are placed at the begenning of every line of the whole file to make it easier to read and help with debugging/parsing.

We then start with a vertical bar. We do not add spaces since it would make it more complex to parse. And we do not put two columns of vertical bars since those are only used for section delimitation (see below).

The measure is ended with vertical bars at the end.

Measures contain the notes. The first two notes of the first section is a C on 3th fret of A string and a C on 1st fret of B string.

The first and last column of each section is ignored. These cannot contain notes. They can however contain special characters like repeat (see below).

## Hammer-On


## Pull-Off


 -->
