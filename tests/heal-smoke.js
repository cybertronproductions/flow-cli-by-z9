#!/usr/bin/env node
"use strict";

// Auto-cura da aba travada, offline: só mata renderer em loop, e só quando alguma aba travou.
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";
process.env.FLOW_CDP_PORT = "9";
const assert = require("node:assert");
const { pickHungRenderers } = require("../src/flow-http-contract");

const a = [
  { type: "browser", id: 1, cpuTime: 100 },
  { type: "GPU", id: 2, cpuTime: 50 },
  { type: "gpu", id: 3, cpuTime: 50 },
  { type: "renderer", id: 10, cpuTime: 200 },
  { type: "renderer", id: 11, cpuTime: 30 }
];
const b = [
  { type: "browser", id: 1, cpuTime: 105 }, // browser a 500%: nunca
  { type: "GPU", id: 2, cpuTime: 52 },      // gpu a 200%: nunca
  { type: "gpu", id: 3, cpuTime: 52 },
  { type: "renderer", id: 10, cpuTime: 201 }, // 1 s/s: em loop
  { type: "renderer", id: 11, cpuTime: 30.05 }, // ocioso
  { type: "renderer", id: 12, cpuTime: 999 }  // nasceu entre as amostras: sem delta, fica
];

assert.deepStrictEqual(pickHungRenderers(a, b, 1000, 0), [], "nenhuma aba travada: não mata nada");
assert.deepStrictEqual(pickHungRenderers(a, b, 1000, 1), [10], "renderer a 1 s/s com aba travada: mata");
assert.deepStrictEqual(pickHungRenderers(a.filter((p) => p.id !== 10), b.filter((p) => p.id !== 10), 1000, 1), [], "renderer ocioso: fica");
assert.deepStrictEqual(pickHungRenderers(a, b, 2000, 1), [], "mesmo delta em 2 s = 50%: fica");

console.log("PASS heal-smoke: só renderer em loop com aba travada; browser, gpu e ocioso nunca.");
