import { TabFile, TabSystem } from "../core/ast";

const SVG_NS = ["http:", "", "www.w3.org", "2000", "svg"].join("/");

const CONFIG = {
  charWidth: 11,
  stringSpacing: 18,
  leftMargin: 36,
  rightMargin: 24,
  topPadding: 38,    // Space for chord names & strum arrows
  bottomPadding: 22,
  noteBoxPadX: 3,
  noteBoxPadY: 6
};

export function renderTabToSvg(ast: TabFile, container: HTMLElement) {
  container.innerHTML = "";

  // Render Song Header (Title, Artist, Capo, Tempo)
  const header = document.createElement("div");
  header.className = "tab-header";
  const title = ast.metadata.title || "Untitled Tab";
  const artist = ast.metadata.artist ? ` — ${ast.metadata.artist}` : "";
  const metaDetails = [
    ast.metadata.capo > 0 ? `Capo ${ast.metadata.capo}` : null,
    `${ast.metadata.tempo} BPM`,
    `${ast.metadata.timeSignature.numerator}/${ast.metadata.timeSignature.denominator}`
  ]
    .filter(Boolean)
    .join("  •  ");

  header.innerHTML = `
    <h2>${escapeHtml(title)}<span>${escapeHtml(artist)}</span></h2>
    <p class="tab-meta">${escapeHtml(metaDetails)}</p>
  `;
  container.appendChild(header);

  // Render Each Section & System
  for (const section of ast.sections) {
    if (section.name && section.name !== "Default") {
      const secTitle = document.createElement("div");
      secTitle.className = "section-title";
      secTitle.textContent = `[${section.name}]`;
      container.appendChild(secTitle);
    }

    for (const system of section.systems) {
      const svg = createSystemSvg(system);
      container.appendChild(svg);
    }
  }
}

function createSystemSvg(system: TabSystem): SVGSVGElement {
  const stringCount = Math.max(6, system.strings.length);
  const firstString = system.strings[0];
  const totalCols = firstString
    ? firstString.measures.reduce((acc, m) => acc + m.width + 1, 0)
    : 40;

  const width = CONFIG.leftMargin + totalCols * CONFIG.charWidth + CONFIG.rightMargin;
  const height = CONFIG.topPadding + (stringCount - 1) * CONFIG.stringSpacing + CONFIG.bottomPadding;

  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.style.maxWidth = `${width}px`;
  svg.classList.add("tab-system-svg");

  // 1. Chord Labels (Top Row)
  if (system.chordLine) {
    const chordRegex = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = chordRegex.exec(system.chordLine.text)) !== null) {
      const colOffset = Math.max(0, match.index - 2);
      const x = CONFIG.leftMargin + colOffset * CONFIG.charWidth;
      svg.appendChild(
        createText(x, 14, match[0], "chord-label")
      );
    }
  }

  // 2. Strum Arrows (↑ / ↓)
  for (const marker of system.strumMarkers) {
    const colOffset = Math.max(0, marker.column - 2);
    const x = CONFIG.leftMargin + colOffset * CONFIG.charWidth;
    const arrow = marker.direction === "down" ? "↓" : "↑";
    svg.appendChild(createText(x, 29, arrow, "strum-arrow"));
  }

  // 3. Horizontal String Lines & String Names (e, B, G, D, A, E)
  const lineEndX = width - CONFIG.rightMargin;
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const y = CONFIG.topPadding + sIdx * CONFIG.stringSpacing;
    const stringName = system.strings[sIdx]?.name ?? ["e", "B", "G", "D", "A", "E"][sIdx];

    svg.appendChild(createText(12, y + 4, stringName, "string-name"));
    svg.appendChild(createLine(CONFIG.leftMargin, y, lineEndX, y, "string-line"));
  }

  // 4. Vertical Measure Bar Lines
  const topY = CONFIG.topPadding;
  const bottomY = CONFIG.topPadding + (stringCount - 1) * CONFIG.stringSpacing;

  // Opening bar line
  svg.appendChild(createLine(CONFIG.leftMargin, topY, CONFIG.leftMargin, bottomY, "bar-line"));

  let cursorCols = 0;
  if (firstString) {
    for (const measure of firstString.measures) {
      cursorCols += measure.width;
      const barX = CONFIG.leftMargin + cursorCols * CONFIG.charWidth;
      svg.appendChild(createLine(barX, topY, barX, bottomY, "bar-line"));
      cursorCols += 1; // Account for '|' character
    }
  }

  // 5. Notes, Harmonics, Slaps & Legato Arcs
  for (let sIdx = 0; sIdx < system.strings.length; sIdx++) {
    const tabString = system.strings[sIdx];
    const y = CONFIG.topPadding + sIdx * CONFIG.stringSpacing;
    let measureOffsetCols = 0;

    for (const measure of tabString.measures) {
      for (const ev of measure.events) {
        const x = CONFIG.leftMargin + (measureOffsetCols + ev.localColumn) * CONFIG.charWidth;

        if (ev.type === "Slap") {
          drawNoteBadge(svg, x, y, "X", "slap-text");
        } else if (ev.type === "Harmonic") {
          drawNoteBadge(svg, x, y, `<${ev.fret}>`, "harmonic-text");
        } else if (ev.type === "Note") {
          drawNoteBadge(svg, x, y, String(ev.fret), "note-text");

          // Draw chained articulations (h, p, /, \)
          let prevX = x;
          for (const step of ev.chain) {
            const targetX =
              CONFIG.leftMargin + (measureOffsetCols + step.localColumn) * CONFIG.charWidth;
            drawNoteBadge(svg, targetX, y, String(step.targetFret), "note-text");

            if (step.type === "SlideUp" || step.type === "SlideDown") {
              svg.appendChild(createLine(prevX + 6, y + 3, targetX - 6, y - 3, "slide-line"));
            } else {
              // Legato arc for HammerOn / PullOff
              const midX = (prevX + targetX) / 2;
              const path = document.createElementNS(SVG_NS, "path");
              path.setAttribute("d", `M ${prevX} ${y - 7} Q ${midX} ${y - 15} ${targetX} ${y - 7}`);
              path.setAttribute("class", "legato-arc");
              svg.appendChild(path);
            }
            prevX = targetX;
          }
        }
      }
      measureOffsetCols += measure.width + 1;
    }
  }

  return svg;
}

function drawNoteBadge(svg: SVGSVGElement, x: number, y: number, label: string, textClass: string) {
  const boxWidth = label.length * 7 + CONFIG.noteBoxPadX * 2;
  const boxHeight = 13;

  // Background mask so string line doesn't cut through fret numbers
  const rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(x - boxWidth / 2));
  rect.setAttribute("y", String(y - boxHeight / 2));
  rect.setAttribute("width", String(boxWidth));
  rect.setAttribute("height", String(boxHeight));
  rect.setAttribute("rx", "2");
  rect.setAttribute("class", "note-bg");
  svg.appendChild(rect);

  const text = createText(x, y + 4, label, textClass);
  text.setAttribute("text-anchor", "middle");
  svg.appendChild(text);
}

function createText(x: number, y: number, content: string, className: string): SVGTextElement {
  const el = document.createElementNS(SVG_NS, "text") as SVGTextElement;
  el.setAttribute("x", String(x));
  el.setAttribute("y", String(y));
  el.setAttribute("class", className);
  el.textContent = content;
  return el;
}

function createLine(x1: number, y1: number, x2: number, y2: number, className: string): SVGLineElement {
  const line = document.createElementNS(SVG_NS, "line") as SVGLineElement;
  line.setAttribute("x1", String(x1));
  line.setAttribute("y1", String(y1));
  line.setAttribute("x2", String(x2));
  line.setAttribute("y2", String(y2));
  line.setAttribute("class", className);
  return line;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
