// src/test/parser.test.ts

import * as assert from "assert";
import { Lexer } from "../core/lexer";
import { Parser } from "../core/parser";

suite("Parser Tests", () => {
  test("Parses single note inside a measure", () => {
    const input = "e|-5---|\n";
    const tokens = new Lexer(input).tokenize();
    const ast = new Parser(tokens).parse();

    const string = ast.sections[0].systems[0].strings[0];
    const measure = string.measures[0];
    const event = measure.events[0];

    assert.strictEqual(string.name, "e");
    assert.strictEqual(measure.width, 5);
    assert.strictEqual(event.type, "Note");
    if (event.type === "Note") {
      assert.strictEqual(event.fret, 5);
      assert.strictEqual(event.localColumn, 1);
      assert.strictEqual(event.chain.length, 0);
    }
  });

  test("Parses hammer-on 5h7 as chained articulation", () => {
    const input = "e|-5h7-|\n";
    const tokens = new Lexer(input).tokenize();
    const ast = new Parser(tokens).parse();

    const event = ast.sections[0].systems[0].strings[0].measures[0].events[0];

    assert.strictEqual(event.type, "Note");
    if (event.type === "Note") {
      assert.strictEqual(event.fret, 5);
      assert.strictEqual(event.localColumn, 1);
      assert.strictEqual(event.chain.length, 1);
      assert.strictEqual(event.chain[0].type, "HammerOn");
      assert.strictEqual(event.chain[0].targetFret, 7);
      assert.strictEqual(event.chain[0].localColumn, 3);
    }
  });

  test("Parses slide up 7/9 as chained articulation", () => {
    const input = "e|-7/9-|\n";
    const tokens = new Lexer(input).tokenize();
    const ast = new Parser(tokens).parse();

    const event = ast.sections[0].systems[0].strings[0].measures[0].events[0];

    assert.strictEqual(event.type, "Note");
    if (event.type === "Note") {
      assert.strictEqual(event.fret, 7);
      assert.strictEqual(event.localColumn, 1);
      assert.strictEqual(event.chain.length, 1);
      assert.strictEqual(event.chain[0].type, "SlideUp");
      assert.strictEqual(event.chain[0].targetFret, 9);
      assert.strictEqual(event.chain[0].localColumn, 3);
    }
  });

  test("Parses harmonic <12> anchored on first digit", () => {
    const input = "e|-<12>-|\n";
    const tokens = new Lexer(input).tokenize();
    const ast = new Parser(tokens).parse();

    const event = ast.sections[0].systems[0].strings[0].measures[0].events[0];

    assert.strictEqual(event.type, "Harmonic");
    if (event.type === "Harmonic") {
      assert.strictEqual(event.fret, 12);
      assert.strictEqual(event.localColumn, 2); // Index of '1' after '|-' and '<'
    }
  });

  test("Parses metadata, section header, strum arrows, and slap", () => {
    const input = [
      "title: Someone You Loved",
      "capo: 1",
      "tempo: 110",
      "",
      "[Intro]",
      "   C",
      "   ↓",
      "e|-0---X---|"
    ].join("\n");

    const tokens = new Lexer(input).tokenize();
    const ast = new Parser(tokens).parse();

    assert.strictEqual(ast.metadata.title, "Someone You Loved");
    assert.strictEqual(ast.metadata.capo, 1);
    assert.strictEqual(ast.metadata.tempo, 110);

    const section = ast.sections[0];
    assert.strictEqual(section.name, "Intro");

    const system = section.systems[0];
    assert.strictEqual(system.chordLine?.text.trim(), "C");
    assert.strictEqual(system.strumMarkers[0].direction, "down");
    assert.strictEqual(system.strumMarkers[0].column, 3);

    const events = system.strings[0].measures[0].events;
    assert.strictEqual(events[0].type, "Note");
    assert.strictEqual(events[1].type, "Slap");
  });
});
